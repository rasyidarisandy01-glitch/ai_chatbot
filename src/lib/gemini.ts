import { NextRequest, NextResponse } from 'next/server';

export function resolveGeminiApiKey(req: NextRequest): string | null {
  const headerKey = req.headers.get('x-gemini-api-key')?.trim();
  if (headerKey && headerKey !== 'your_api_key_here') {
    return headerKey;
  }

  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && envKey !== 'your_api_key_here') {
    return envKey;
  }

  return null;
}

export function getGeminiErrorStatusAndMessage(error: unknown): {
  status: number;
  message: string;
} {
  const errObj = error as { status?: number; code?: number; message?: string } | null;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : 'An unexpected error occurred while communicating with Gemini.';

  const lower = rawMessage.toLowerCase();
  const explicitStatus = typeof errObj?.status === 'number' ? errObj.status : undefined;

  if (
    explicitStatus === 429 ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted')
  ) {
    return {
      status: 429,
      message: 'API quota or rate limit exceeded. Please wait a moment and try again.',
    };
  }

  if (
    explicitStatus === 401 ||
    explicitStatus === 403 ||
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return {
      status: 401,
      message:
        'Invalid or unauthorized Gemini API key. Please check your API key in the header or .env.local.',
    };
  }

  if (explicitStatus === 400 || lower.includes('invalid argument')) {
    return {
      status: 400,
      message: rawMessage,
    };
  }

  if (explicitStatus === 404 || lower.includes('not found')) {
    return {
      status: 404,
      message: `Requested model or resource was not found: ${rawMessage}`,
    };
  }

  return {
    status: explicitStatus && explicitStatus >= 400 && explicitStatus < 600 ? explicitStatus : 500,
    message: rawMessage,
  };
}

export function missingApiKeyResponse() {
  return NextResponse.json(
    {
      error:
        'No valid Gemini API key configured. Add GEMINI_API_KEY to .env.local or click "API Key" in the header.',
    },
    { status: 401 }
  );
}
