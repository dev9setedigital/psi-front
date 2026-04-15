import { PageSpeedRequestError } from './page-speed-error.js';
import { PageSpeedApiResponse, Strategy } from '../types/pagespeed.js';

const PAGE_SPEED_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

interface RunPageSpeedTestParams {
  url: string;
  strategy: Strategy;
  apiKey?: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

export async function runPageSpeedTest(params: RunPageSpeedTestParams): Promise<PageSpeedApiResponse> {
  const query = new URLSearchParams({
    url: params.url,
    strategy: params.strategy,
  });

  if (params.apiKey) {
    query.set('key', params.apiKey);
  }

  const timeout = AbortSignal.timeout(params.timeoutMs);
  const signal = params.signal ? AbortSignal.any([timeout, params.signal]) : timeout;

  try {
    const response = await fetch(`${PAGE_SPEED_ENDPOINT}?${query.toString()}`, {
      signal,
      headers: {
        accept: 'application/json',
      },
    });

    const text = await response.text();
    const payload = parseApiResponse(text, response.status, response.statusText);

    if (!response.ok) {
      throw buildHttpError(response.status, response.statusText, payload);
    }

    return payload;
  } catch (error) {
    if (error instanceof PageSpeedRequestError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new PageSpeedRequestError(
        'timeout',
        `Tempo limite excedido ao chamar o PageSpeed Insights (${params.timeoutMs}ms)`,
      );
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new PageSpeedRequestError('cancelled', 'Analise cancelada antes de concluir a chamada ao PageSpeed Insights');
    }

    if (error instanceof TypeError) {
      throw buildNetworkError(error);
    }

    const message = error instanceof Error ? error.message : 'Falha inesperada ao chamar o PageSpeed Insights';
    throw new PageSpeedRequestError('upstream', message);
  }
}

function parseApiResponse(text: string, status: number, statusText: string): PageSpeedApiResponse {
  try {
    return JSON.parse(text) as PageSpeedApiResponse;
  } catch {
    throw new PageSpeedRequestError(
      'invalid_response',
      `O PageSpeed Insights retornou uma resposta invalida (${status} ${statusText})`,
      status,
    );
  }
}

function extractErrorMessage(payload: PageSpeedApiResponse): string | undefined {
  const message = payload.error?.message;
  return typeof message === 'string' && message.trim() ? message : undefined;
}

function buildHttpError(status: number, statusText: string, payload: PageSpeedApiResponse): PageSpeedRequestError {
  const details = extractErrorMessage(payload);
  const suffix = details ? `: ${details}` : '';

  if (status === 429) {
    return new PageSpeedRequestError(
      'rate_limit',
      `Limite ou quota do PageSpeed Insights excedido (${status} ${statusText})${suffix}`,
      status,
    );
  }

  if (status === 401 || status === 403) {
    const code = details?.toLowerCase().includes('quota') ? 'rate_limit' : 'unauthorized';
    const message =
      code === 'rate_limit'
        ? `Limite ou quota do PageSpeed Insights excedido (${status} ${statusText})${suffix}`
        : `A API do PageSpeed Insights rejeitou a credencial ou permissao (${status} ${statusText})${suffix}`;

    return new PageSpeedRequestError(code, message, status);
  }

  if (status === 400) {
    return new PageSpeedRequestError(
      'bad_request',
      `A requisicao foi rejeitada pelo PageSpeed Insights (${status} ${statusText})${suffix}`,
      status,
    );
  }

  return new PageSpeedRequestError(
    'upstream',
    `Falha na chamada ao PageSpeed Insights (${status} ${statusText})${suffix}`,
    status,
  );
}

function buildNetworkError(error: TypeError): PageSpeedRequestError {
  const cause = Reflect.get(error, 'cause');
  const code = typeof cause === 'object' && cause !== null ? Reflect.get(cause, 'code') : undefined;
  const normalizedCode = typeof code === 'string' ? code : undefined;

  if (normalizedCode === 'ENOTFOUND' || normalizedCode === 'EAI_AGAIN') {
    return new PageSpeedRequestError('network', 'Falha ao resolver a rede para acessar o PageSpeed Insights');
  }

  if (
    normalizedCode === 'ECONNRESET' ||
    normalizedCode === 'ECONNREFUSED' ||
    normalizedCode === 'EHOSTUNREACH' ||
    normalizedCode === 'ENETUNREACH' ||
    normalizedCode === 'ETIMEDOUT' ||
    normalizedCode === 'EPERM'
  ) {
    return new PageSpeedRequestError(
      'network',
      'Falha de rede ao conectar com o PageSpeed Insights. Verifique conectividade, firewall ou sandbox.',
    );
  }

  return new PageSpeedRequestError('network', 'Falha de rede ao chamar o PageSpeed Insights');
}
