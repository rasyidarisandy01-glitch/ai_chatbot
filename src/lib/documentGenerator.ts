import * as XLSX from 'xlsx';
import PptxGenJS from 'pptxgenjs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { tryParseGeneratedJson } from '@/lib/generatedFiles';

type JsonRecord = Record<string, unknown>;
type TableData = {
  headers?: unknown[];
  rows?: unknown[][];
};
const MIME_TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml;charset=utf-8',
  '.png': 'image/png',
  '.xlsx':
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx':
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.pdf': 'application/pdf',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function sanitizeSvg(source: string): string {
  const svg = source.trim().replace(/^<\?xml[^>]*>\s*/i, '');
  if (!/^<svg\b/i.test(svg)) {
    throw new Error('The image file must contain SVG markup.');
  }
  if (/\son\w+\s*=/i.test(svg) || /<(?:script|foreignObject)\b/i.test(svg)) {
    throw new Error('The SVG contains unsupported active content.');
  }
  if (
    /\b(?:href|src)\s*=\s*["']\s*(?:https?:|\/\/|data:)/i.test(svg) ||
    /url\(\s*["']?\s*(?:https?:|\/\/|data:)/i.test(svg)
  ) {
    throw new Error('SVG images cannot use external or embedded image URLs.');
  }
  if (/\bxmlns\s*=/i.test(svg)) {
    return svg.replace(/\bxmlns\s*=\s*(["'])[^"']*\1/i, 'xmlns="http://www.w3.org/2000/svg"');
  }
  return svg.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
}

function svgDimensions(svg: string): { width: number; height: number } {
  const viewBox = svg.match(
    /\bviewBox\s*=\s*["']\s*([\d.+-]+)[ ,]+([\d.+-]+)[ ,]+([\d.+-]+)[ ,]+([\d.+-]+)\s*["']/i
  );
  const width = viewBox
    ? Number(viewBox[3])
    : Number(svg.match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1]);
  const height = viewBox
    ? Number(viewBox[4])
    : Number(svg.match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1]);
  if (width > 0 && height > 0) {
    const scale = 1024 / Math.max(width, height);
    return { width: Math.round(width * scale), height: Math.round(height * scale) };
  }
  return { width: 1024, height: 1024 };
}

async function generateSvg(source: string): Promise<Blob> {
  const svg = sanitizeSvg(source);
  return new Blob([svg], { type: MIME_TYPES['.svg'] });
}

async function generatePng(source: string): Promise<Blob> {
  const svg = sanitizeSvg(source);
  const dimensions = svgDimensions(svg);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: MIME_TYPES['.svg'] }));
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = svgUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not create an image canvas.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error('Could not export PNG image.')),
        'image/png'
      );
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function isBinaryDocumentFilename(filename: string): boolean {
  return Object.keys(MIME_TYPES).some((extension) =>
    filename.toLowerCase().endsWith(extension)
  );
}

function parseDocumentJson(value: string): JsonRecord {
  try {
    const parsed = tryParseGeneratedJson(value);
    if (!parsed) throw new Error('The document data must be a JSON object.');
    return parsed;
  } catch {
    throw new Error(
      'The generated document JSON is incomplete or malformed. Ask Nyx to regenerate the file and try again.'
    );
  }
}

function text(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'string' ? value : String(value);
}

function rowsFrom(value: unknown): TableData {
  if (!value || typeof value !== 'object') return {};
  const candidate = value as TableData;
  return {
    headers: Array.isArray(candidate.headers) ? candidate.headers : [],
    rows: Array.isArray(candidate.rows) ? candidate.rows : [],
  };
}

function generateSpreadsheet(data: JsonRecord): Blob {
  const workbook = XLSX.utils.book_new();
  const sheets = Array.isArray(data.sheets) ? data.sheets : [];
  if (sheets.length === 0) {
    throw new Error('The spreadsheet JSON must contain at least one sheet.');
  }

  sheets.forEach((value, index) => {
    const sheet =
      value && typeof value === 'object' ? (value as JsonRecord) : {};
    const headers = Array.isArray(sheet.headers) ? sheet.headers : [];
    const rows = Array.isArray(sheet.rows) ? sheet.rows : [];
    const values = [headers, ...rows];
    const matrix = values.map((row) =>
      (Array.isArray(row) ? row : []).map((cell) =>
        typeof cell === 'string' && cell.startsWith('=')
          ? { f: cell.slice(1) }
          : cell
      )
    );
    const worksheet = XLSX.utils.aoa_to_sheet(matrix);
    const width = Math.max(0, ...values.map((row) => row.length));
    worksheet['!cols'] = Array.from({ length: width }, (_, columnIndex) => ({
      wch: Math.min(
        48,
        Math.max(
          10,
          ...values.map((row) => text(row[columnIndex]).length + 2)
        )
      ),
    }));
    const requestedName = text(sheet.name).trim();
    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      (requestedName || `Sheet${index + 1}`).slice(0, 31)
    );
  });

  const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  const bytes = base64ToBytes(base64);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type: MIME_TYPES['.xlsx'] });
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function generatePresentation(data: JsonRecord): Promise<Blob> {
  const presentation = new PptxGenJS();
  presentation.layout = 'LAYOUT_WIDE';
  presentation.author = 'Nyx';
  presentation.subject = text(data.subtitle);
  presentation.title = text(data.title) || 'Presentation';
  presentation.theme = {
    headFontFace: 'Aptos Display',
    bodyFontFace: 'Aptos',
  };

  const titleSlide = presentation.addSlide();
  titleSlide.background = { color: '111827' };
  titleSlide.addText(text(data.title) || 'Presentation', {
    x: 0.8,
    y: 1.8,
    w: 11.7,
    h: 1,
    fontFace: 'Aptos Display',
    fontSize: 32,
    bold: true,
    color: 'F9FAFB',
    align: 'center',
    breakLine: false,
  });
  if (text(data.subtitle)) {
    titleSlide.addText(text(data.subtitle), {
      x: 1,
      y: 3,
      w: 11.3,
      h: 0.6,
      fontFace: 'Aptos',
      fontSize: 18,
      color: '93C5FD',
      align: 'center',
    });
  }

  const slides = Array.isArray(data.slides) ? data.slides : [];
  slides.forEach((value) => {
    const content =
      value && typeof value === 'object' ? (value as JsonRecord) : {};
    const slide = presentation.addSlide();
    slide.background = { color: 'F8FAFC' };
    slide.addText(text(content.title) || 'Untitled', {
      x: 0.65,
      y: 0.4,
      w: 12,
      h: 0.65,
      fontFace: 'Aptos Display',
      fontSize: 25,
      bold: true,
      color: '111827',
      breakLine: false,
    });

    let y = 1.35;
    const bullets = Array.isArray(content.bullets) ? content.bullets : [];
    bullets.forEach((bullet) => {
      slide.addText(text(bullet), {
        x: 0.9,
        y,
        w: 11.3,
        h: 0.45,
        fontFace: 'Aptos',
        fontSize: 17,
        color: '334155',
        bullet: { indent: 18 },
        breakLine: false,
      });
      y += 0.58;
    });

    if (content.table) {
      const table = rowsFrom(content.table);
      const tableRows = [
        (table.headers ?? []).map(text),
        ...(table.rows ?? []).map((row) => row.map(text)),
      ];
      if (tableRows.some((row) => row.length > 0)) {
        slide.addTable(
          tableRows.map((row) => row.map((cell) => ({ text: cell }))),
          {
            x: 0.75,
            y: Math.min(y + 0.15, 5.2),
            w: 11.8,
            fontFace: 'Aptos',
            fontSize: 12,
            color: '1F2937',
            border: { type: 'solid', color: 'CBD5E1', pt: 0.7 },
            fill: { color: 'FFFFFF' },
            rowH: 0.35,
            margin: 0.08,
          }
        );
      }
    }

    const notes = text(content.notes).trim();
    if (notes) slide.addNotes(notes);
  });

  const output = await presentation.write({ outputType: 'blob' });
  const pptxBlob =
    output instanceof Blob ? output : new Blob([output as ArrayBuffer]);
  return new Blob([pptxBlob], { type: MIME_TYPES['.pptx'] });
}

function generatePdf(data: JsonRecord): Blob {
  const document = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const margin = 18;
  let y = 20;

  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - margin) {
      document.addPage();
      y = margin;
    }
  };

  document.setFont('helvetica', 'bold');
  document.setFontSize(22);
  const titleLines = document.splitTextToSize(
    text(data.title) || 'Document',
    pageWidth - margin * 2
  );
  document.text(titleLines, margin, y);
  y += titleLines.length * 10 + 3;

  if (text(data.subtitle)) {
    document.setFont('helvetica', 'normal');
    document.setFontSize(12);
    const subtitleLines = document.splitTextToSize(
      text(data.subtitle),
      pageWidth - margin * 2
    );
    ensureSpace(subtitleLines.length * 6 + 4);
    document.text(subtitleLines, margin, y);
    y += subtitleLines.length * 6 + 6;
  }

  const sections = Array.isArray(data.sections) ? data.sections : [];
  sections.forEach((value) => {
    const section =
      value && typeof value === 'object' ? (value as JsonRecord) : {};
    if (text(section.heading)) {
      ensureSpace(12);
      document.setFont('helvetica', 'bold');
      document.setFontSize(15);
      document.text(text(section.heading), margin, y);
      y += 8;
    }
    const paragraphs = Array.isArray(section.paragraphs)
      ? section.paragraphs
      : [];
    paragraphs.forEach((paragraph) => {
      const lines = document.splitTextToSize(
        text(paragraph),
        pageWidth - margin * 2
      );
      ensureSpace(lines.length * 5.5 + 3);
      document.setFont('helvetica', 'normal');
      document.setFontSize(10.5);
      document.text(lines, margin, y);
      y += lines.length * 5.5 + 4;
    });

    const bullets = Array.isArray(section.bullets) ? section.bullets : [];
    bullets.forEach((bullet) => {
      const lines = document.splitTextToSize(
        `• ${text(bullet)}`,
        pageWidth - margin * 2 - 3
      );
      ensureSpace(lines.length * 5.5 + 2);
      document.setFont('helvetica', 'normal');
      document.setFontSize(10.5);
      document.text(lines, margin + 2, y);
      y += lines.length * 5.5 + 2;
    });

    if (section.table) {
      const table = rowsFrom(section.table);
      const headers = (table.headers ?? []).map(text);
      const body = (table.rows ?? []).map((row) => row.map(text));
      if (headers.length > 0 || body.length > 0) {
        autoTable(document, {
          startY: y,
          margin: { left: margin, right: margin },
          head: headers.length > 0 ? [headers] : [],
          body,
          theme: 'grid',
          styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5 },
          headStyles: { fillColor: [30, 64, 100], textColor: 255 },
          didDrawPage: () => {
            y = margin;
          },
        });
        y = (document as jsPDF & { lastAutoTable?: { finalY: number } })
          .lastAutoTable?.finalY ?? y;
        y += 8;
      }
    }
    y += 3;
  });

  const pageCount = document.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    document.setPage(page);
    document.setFont('helvetica', 'normal');
    document.setFontSize(8);
    document.setTextColor(100);
    document.text(
      `Page ${page} of ${pageCount}`,
      pageWidth - margin,
      pageHeight - 8,
      { align: 'right' }
    );
  }
  return document.output('blob');
}

function tableToDocx(tableData: unknown): Table | null {
  if (!tableData || typeof tableData !== 'object') return null;
  const { headers = [], rows = [] } = rowsFrom(tableData);
  const sourceRows = [
    ...(headers.length > 0 ? [headers] : []),
    ...rows,
  ];
  if (sourceRows.length === 0) return null;
  const tableRows = sourceRows.map(
    (row, rowIndex) =>
      new TableRow({
        tableHeader: rowIndex === 0 && headers.length > 0,
        children: row.map(
          (cell) =>
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: text(cell),
                      bold: rowIndex === 0 && headers.length > 0,
                    }),
                  ],
                }),
              ],
              ...(rowIndex === 0 && headers.length > 0
                ? { shading: { fill: 'E2E8F0' } }
                : {}),
            })
        ),
      })
  );
  return new Table({
    rows: tableRows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    },
  });
}

async function generateWordDocument(data: JsonRecord): Promise<Blob> {
  const children: Array<Paragraph | Table> = [];
  const title = text(data.title);
  if (title) {
    children.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.CENTER,
      })
    );
  }
  if (text(data.subtitle)) {
    children.push(
      new Paragraph({
        text: text(data.subtitle),
        alignment: AlignmentType.CENTER,
        spacing: { after: 360 },
      })
    );
  }

  const sections = Array.isArray(data.sections) ? data.sections : [];
  sections.forEach((value) => {
    const section =
      value && typeof value === 'object' ? (value as JsonRecord) : {};
    if (text(section.heading)) {
      children.push(
        new Paragraph({
          text: text(section.heading),
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 240, after: 120 },
        })
      );
    }
    const paragraphs = Array.isArray(section.paragraphs)
      ? section.paragraphs
      : [];
    paragraphs.forEach((paragraph) =>
      children.push(
        new Paragraph({
          text: text(paragraph),
          spacing: { after: 160 },
        })
      )
    );
    const bullets = Array.isArray(section.bullets) ? section.bullets : [];
    bullets.forEach((bullet) =>
      children.push(
        new Paragraph({
          text: text(bullet),
          bullet: { level: 0 },
          spacing: { after: 80 },
        })
      )
    );
    const table = tableToDocx(section.table);
    if (table) children.push(table);
  });

  const document = new Document({
    sections: [{ children }],
  });
  return Packer.toBlob(document);
}

export async function generateDocumentBlob(
  filename: string,
  source: string
): Promise<Blob> {
  const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase();
  if (!MIME_TYPES[extension]) {
    throw new Error(`Unsupported document type: ${extension}`);
  }
  if (extension === '.svg') return generateSvg(source);
  if (extension === '.png') return generatePng(source);
  const data = parseDocumentJson(source);
  switch (extension) {
    case '.xlsx':
      return generateSpreadsheet(data);
    case '.pptx':
      return generatePresentation(data);
    case '.pdf':
      return generatePdf(data);
    case '.docx':
      return generateWordDocument(data);
    default:
      throw new Error(`Unsupported document type: ${extension}`);
  }
}
