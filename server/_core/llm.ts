import { ENV } from "./env";

export type Role = "system" | "user" | "assistant" | "tool" | "function";

export type TextContent = {
  type: "text";
  text: string;
};

export type ImageContent = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "auto" | "low" | "high";
  };
};

export type FileContent = {
  type: "file_url";
  file_url: {
    url: string;
    mime_type?: "audio/mpeg" | "audio/wav" | "application/pdf" | "audio/mp4" | "video/mp4" ;
  };
};

export type MessageContent = string | TextContent | ImageContent | FileContent;

export type Message = {
  role: Role;
  content: MessageContent | MessageContent[];
  name?: string;
  tool_call_id?: string;
};

export type Tool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ToolChoicePrimitive = "none" | "auto" | "required";
export type ToolChoiceByName = { name: string };
export type ToolChoiceExplicit = {
  type: "function";
  function: {
    name: string;
  };
};

export type ToolChoice =
  | ToolChoicePrimitive
  | ToolChoiceByName
  | ToolChoiceExplicit;

export type InvokeParams = {
  messages: Message[];
  tools?: Tool[];
  toolChoice?: ToolChoice;
  tool_choice?: ToolChoice;
  maxTokens?: number;
  max_tokens?: number;
  timeoutMs?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type InvokeResult = {
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: Role;
      content: string | Array<TextContent | ImageContent | FileContent>;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

const ensureArray = (
  value: MessageContent | MessageContent[]
): MessageContent[] => (Array.isArray(value) ? value : [value]);

const normalizeContentPart = (
  part: MessageContent
): TextContent | ImageContent | FileContent => {
  if (typeof part === "string") {
    return { type: "text", text: part };
  }

  if (part.type === "text") {
    return part;
  }

  if (part.type === "image_url") {
    return part;
  }

  if (part.type === "file_url") {
    return part;
  }

  throw new Error("Unsupported message content part");
};

const normalizeMessage = (message: Message) => {
  const { role, name, tool_call_id } = message;

  if (role === "tool" || role === "function") {
    const content = ensureArray(message.content)
      .map(part => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");

    return {
      role,
      name,
      tool_call_id,
      content,
    };
  }

  const contentParts = ensureArray(message.content).map(normalizeContentPart);

  // If there's only text content, collapse to a single string for compatibility
  if (contentParts.length === 1 && contentParts[0].type === "text") {
    return {
      role,
      name,
      content: contentParts[0].text,
    };
  }

  return {
    role,
    name,
    content: contentParts,
  };
};

const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  tools: Tool[] | undefined
): "none" | "auto" | ToolChoiceExplicit | undefined => {
  if (!toolChoice) return undefined;

  if (toolChoice === "none" || toolChoice === "auto") {
    return toolChoice;
  }

  if (toolChoice === "required") {
    if (!tools || tools.length === 0) {
      throw new Error(
        "tool_choice 'required' was provided but no tools were configured"
      );
    }

    if (tools.length > 1) {
      throw new Error(
        "tool_choice 'required' needs a single tool or specify the tool name explicitly"
      );
    }

    return {
      type: "function",
      function: { name: tools[0].function.name },
    };
  }

  if ("name" in toolChoice) {
    return {
      type: "function",
      function: { name: toolChoice.name },
    };
  }

  return toolChoice;
};

export const DEFAULT_LLM_MAX_TOKENS = 1024;
export const MAX_LLM_TOKENS_CAP = 4096;
export const DEFAULT_LLM_TIMEOUT_MS = 30_000;

function isAllowedLocalHttpHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]";
}

export function getConfiguredLlmCredentials(): { apiUrl: string; apiKey: string } | null {
  const rawUrl = (process.env.BUILT_IN_FORGE_API_URL ?? ENV.forgeApiUrl ?? "").trim();
  const rawKey = (process.env.BUILT_IN_FORGE_API_KEY ?? ENV.forgeApiKey ?? "").trim();
  if (!rawUrl || !rawKey) return null;

  try {
    const parsed = new URL(rawUrl);
    const isProd = (process.env.NODE_ENV ?? (ENV.isProduction ? "production" : "development")) === "production";
    if (parsed.protocol === "https:") {
      return { apiUrl: rawUrl.replace(/\/+$/, ""), apiKey: rawKey };
    }
    if (!isProd && parsed.protocol === "http:" && isAllowedLocalHttpHost(parsed.hostname)) {
      return { apiUrl: rawUrl.replace(/\/+$/, ""), apiKey: rawKey };
    }
    return null;
  } catch {
    return null;
  }
}

export function isLLMConfigured(): boolean {
  return getConfiguredLlmCredentials() !== null;
}

export function resolveApiUrl(): string {
  const rawUrl = (process.env.BUILT_IN_FORGE_API_URL ?? ENV.forgeApiUrl ?? "").trim();
  if (!rawUrl) {
    throw new Error(
      "LLM service is not configured: BUILT_IN_FORGE_API_URL is missing (no default fallback endpoint is permitted)"
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("LLM service configuration error: BUILT_IN_FORGE_API_URL is not a valid URL");
  }
  const isProd = (process.env.NODE_ENV ?? (ENV.isProduction ? "production" : "development")) === "production";
  if (parsed.protocol !== "https:" && (isProd || parsed.protocol !== "http:" || !isAllowedLocalHttpHost(parsed.hostname))) {
    throw new Error("LLM service configuration error: BUILT_IN_FORGE_API_URL must use HTTPS");
  }
  return `${rawUrl.replace(/\/+$/, "")}/v1/chat/completions`;
}

const assertApiKey = (): string => {
  const rawKey = (process.env.BUILT_IN_FORGE_API_KEY ?? ENV.forgeApiKey ?? "").trim();
  if (!rawKey) {
    throw new Error("LLM service is not configured: BUILT_IN_FORGE_API_KEY is missing");
  }
  return rawKey;
};

export function sanitizeLlmErrorSnippet(rawErrorText: string): string {
  if (!rawErrorText) return "empty_error_body";
  return rawErrorText
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, "Bearer [REDACTED]")
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_KEY]")
    .replace(/(["']?(?:api[_-]?key|token|secret|authorization)["']?\s*[:=]\s*["']?)[^"',\s}]+/gi, "$1[REDACTED]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

const normalizeResponseFormat = ({
  responseFormat,
  response_format,
  outputSchema,
  output_schema,
}: {
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
}):
  | { type: "json_schema"; json_schema: JsonSchema }
  | { type: "text" }
  | { type: "json_object" }
  | undefined => {
  const explicitFormat = responseFormat || response_format;
  if (explicitFormat) {
    if (
      explicitFormat.type === "json_schema" &&
      !explicitFormat.json_schema?.schema
    ) {
      throw new Error(
        "responseFormat json_schema requires a defined schema object"
      );
    }
    return explicitFormat;
  }

  const schema = outputSchema || output_schema;
  if (!schema) return undefined;

  if (!schema.name || !schema.schema) {
    throw new Error("outputSchema requires both name and schema");
  }

  return {
    type: "json_schema",
    json_schema: {
      name: schema.name,
      schema: schema.schema,
      ...(typeof schema.strict === "boolean" ? { strict: schema.strict } : {}),
    },
  };
};

export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  // Validate BOTH explicit endpoint URL and API key BEFORE constructing or sending any payload
  const endpointUrl = resolveApiUrl();
  const apiKey = assertApiKey();

  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    maxTokens,
    max_tokens,
    timeoutMs,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
  } = params;

  const requestedTokens = maxTokens ?? max_tokens ?? DEFAULT_LLM_MAX_TOKENS;
  const boundedMaxTokens = Math.max(
    1,
    Math.min(MAX_LLM_TOKENS_CAP, Math.floor(Number.isFinite(requestedTokens) ? requestedTokens : DEFAULT_LLM_MAX_TOKENS))
  );
  const effectiveTimeoutMs = Math.max(
    1_000,
    Math.min(120_000, Math.floor(timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS))
  );

  const payload: Record<string, unknown> = {
    model: "gemini-2.5-flash",
    messages: messages.map(normalizeMessage),
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
  }

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools
  );
  if (normalizedToolChoice) {
    payload.tool_choice = normalizedToolChoice;
  }

  payload.max_tokens = boundedMaxTokens;

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  if (normalizedResponseFormat) {
    payload.response_format = normalizedResponseFormat;
  }

  const response = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(effectiveTimeoutMs),
  });

  if (!response.ok) {
    let rawError = "";
    try {
      rawError = await response.text();
    } catch {
      rawError = "";
    }
    const safeSnippet = sanitizeLlmErrorSnippet(rawError);
    throw new Error(
      `LLM invoke failed: HTTP ${response.status} (${safeSnippet})`
    );
  }

  return (await response.json()) as InvokeResult;
}
