from typing import Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field, field_validator, model_validator
import json
import time
import uuid

class FunctionCall(BaseModel):
    name: str
    arguments: str

class ToolCall(BaseModel):
    id: str = Field(default_factory=lambda: f"call_{uuid.uuid4().hex[:12]}")
    type: Literal["function"] = "function"
    function: FunctionCall
    extra_content: Optional[Dict[str, Any]] = None

class ChatMessage(BaseModel):
    role: Literal["system", "developer", "user", "assistant", "tool", "function"]
    content: Optional[Union[str, List[Dict[str, Any]]]] = None
    reasoning_content: Optional[str] = None
    reasoning_details: Optional[List[Dict[str, Any]]] = None
    name: Optional[str] = None
    tool_calls: Optional[List[ToolCall]] = None
    tool_call_id: Optional[str] = None
    is_error: Optional[bool] = None
    cache_control: Optional[Dict[str, Any]] = None

def openrouter_reasoning_details(details: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Convert only unsigned Responses plaintext; never reinterpret opaque history."""
    result = []
    for detail in details:
        if detail.get("type") != "reasoning":
            result.append(detail)
            continue
        if detail.get("encrypted_content") is not None or set(detail) - {
            "type", "id", "index", "status", "summary", "content", "encrypted_content",
        }:
            raise ValueError("OpenRouter cannot preserve opaque Responses reasoning history")
        start = len(result)
        for field, part_type, kind, text_key in (
            ("summary", "summary_text", "reasoning.summary", "summary"),
            ("content", "reasoning_text", "reasoning.text", "text"),
        ):
            parts = detail.get(field)
            if parts is None:
                parts = []
            if not isinstance(parts, list):
                raise ValueError("Invalid Responses reasoning parts")
            for part in parts:
                if not isinstance(part, dict) or part.get("type") != part_type or set(part) - {"type", "text"} or not isinstance(part.get("text"), str):
                    raise ValueError("Unsupported Responses reasoning part")
                result.append({"type": kind, text_key: part["text"], "index": len(result),
                               **({"id": detail["id"]} if detail.get("id") else {})})
        if len(result) == start:
            raise ValueError("Responses reasoning history has no plaintext")
    return result


class ResponsesRequest(BaseModel):
    model: str
    input: Union[str, List[Dict[str, Any]]]
    instructions: Optional[str] = None
    stream: bool = False
    temperature: Optional[float] = None
    top_p: Optional[float] = None
    max_output_tokens: Optional[int] = None
    reasoning: Optional[Dict[str, Any]] = None
    tools: Optional[List[Dict[str, Any]]] = None
    tool_choice: Optional[Union[str, Dict[str, Any]]] = None
    parallel_tool_calls: Optional[bool] = None
    prompt_cache_key: Optional[str] = Field(default=None, max_length=512)
    previous_response_id: Optional[str] = None
    conversation: Optional[Union[str, Dict[str, Any]]] = None
    store: Optional[bool] = None
    background: Optional[bool] = None
    include: Optional[List[str]] = None
    metadata: Optional[Dict[str, Any]] = None
    service_tier: Optional[str] = None
    truncation: Optional[str] = None
    user: Optional[str] = None

    def to_chat_request(self) -> "ChatCompletionRequest":
        if self.previous_response_id or self.conversation:
            raise ValueError("previous_response_id/conversation are not supported: the router stores no Responses state; resend the full input")
        if self.background:
            raise ValueError("background Responses are not supported")
        if self.store:
            raise ValueError("store=true is not supported; this router does not persist response state")
        messages: List[ChatMessage] = []
        if self.instructions:
            messages.append(ChatMessage(role="system", content=self.instructions))
        if isinstance(self.input, str):
            messages.append(ChatMessage(role="user", content=self.input))
        else:
            seen_calls: set = set()
            seen_outputs: set = set()
            for item in self.input:
                if not isinstance(item, dict):
                    raise ValueError("Responses input items must be objects")
                kind = item.get("type", "message")
                if kind in ("function_call", "function_call_output") and not item.get("call_id"):
                    raise ValueError("Responses tool items require a non-empty call_id")
                if kind == "function_call":
                    if item["call_id"] in seen_calls:
                        raise ValueError("Responses function_call call_id must be unique")
                    seen_calls.add(item["call_id"])
                if kind == "function_call_output":
                    if item["call_id"] not in seen_calls:
                        raise ValueError("Responses function_call_output must follow its function_call")
                    if item["call_id"] in seen_outputs:
                        raise ValueError("Responses function_call_output call_id must be unique")
                    seen_outputs.add(item["call_id"])
                if kind == "function_call":
                    messages.append(ChatMessage(role="assistant", tool_calls=[ToolCall(
                        id=item["call_id"], function=FunctionCall(name=item["name"], arguments=item["arguments"]),
                        extra_content=item.get("extra_content"),
                    )]))
                elif kind == "function_call_output":
                    output = item.get("output", "")
                    messages.append(ChatMessage(role="tool", tool_call_id=item["call_id"],
                        content=output if isinstance(output, str) else json.dumps(output)))
                elif kind == "message":
                    role = item.get("role", "user")
                    content = item.get("content")
                    if isinstance(content, list):
                        converted = []
                        for part in content:
                            if not isinstance(part, dict):
                                raise ValueError("Responses content blocks must be objects")
                            if part.get("type") in ("input_text", "output_text", "text"):
                                converted.append({**part, "type": "text"})
                            elif part.get("type") == "input_image":
                                image_url = part.get("image_url")
                                if not isinstance(image_url, str) or not image_url:
                                    raise ValueError("Responses input_image requires an image_url; file IDs are not supported")
                                converted.append({"type": "image_url", "image_url": {
                                    "url": image_url, **({"detail": part["detail"]} if "detail" in part else {}),
                                }})
                            else:
                                raise ValueError(f"Unsupported Responses content type: {part.get('type')}")
                        content = converted
                    messages.append(ChatMessage(role=role, content=content,
                        tool_calls=item.get("tool_calls"), tool_call_id=item.get("tool_call_id")))
                elif kind == "reasoning":
                    messages.append(ChatMessage(role="assistant", reasoning_details=[dict(item)]))
                else:
                    raise ValueError(f"Unsupported Responses input item type: {kind}")
        tools = None if self.tools is None else [
            {"type": "function", "function": {k: tool[k] for k in
                ("name", "description", "parameters", "strict") if k in tool}}
            if tool.get("type") == "function" and "function" not in tool else tool
            for tool in self.tools
        ]
        choice = self.tool_choice
        if isinstance(choice, dict) and choice.get("type") == "function" and "name" in choice:
            choice = {"type": "function", "function": {"name": choice["name"]}}
        return ChatCompletionRequest(
            model=self.model,
            messages=messages,
            temperature=self.temperature,
            top_p=self.top_p,
            max_tokens=self.max_output_tokens,
            stream=self.stream,
            reasoning=self.reasoning,
            tools=tools,
            tool_choice=choice,
            parallel_tool_calls=self.parallel_tool_calls,
            prompt_cache_key=self.prompt_cache_key,
        )

class ChatCompletionRequest(BaseModel):
    model: str
    messages: List[ChatMessage]
    temperature: Optional[float] = None
    top_p: Optional[float] = None
    n: Optional[int] = 1
    stream: Optional[bool] = False
    stream_options: Optional[Dict[str, Any]] = None
    stop: Optional[Union[str, List[str]]] = None
    max_tokens: Optional[int] = None
    max_completion_tokens: Optional[int] = None
    presence_penalty: Optional[float] = None
    frequency_penalty: Optional[float] = None
    logit_bias: Optional[Dict[str, float]] = None
    user: Optional[str] = None
    response_format: Optional[Dict[str, Any]] = None
    seed: Optional[int] = None
    tools: Optional[List[Dict[str, Any]]] = None
    tool_choice: Optional[Union[str, Dict[str, Any]]] = None
    parallel_tool_calls: Optional[bool] = None
    metadata: Optional[Dict[str, Any]] = None
    reasoning_effort: Optional[str] = None
    reasoning: Optional[Dict[str, Any]] = None
    thinking: Optional[Dict[str, Any]] = None
    prompt_cache_key: Optional[str] = Field(default=None, max_length=512)

    @model_validator(mode="wrap")
    @classmethod
    def preserve_unknown_parameter_names(cls, values, handler):
        request = handler(values)
        if isinstance(values, dict):
            names = [key for key in values if key not in cls.model_fields]
            for index, message in enumerate(values.get("messages", [])):
                if isinstance(message, dict):
                    names.extend(f"messages[{index}].{key}" for key in message if key not in ChatMessage.model_fields)
            # Names only, no values; ordinary serialization/provider behavior is unchanged.
            object.__setattr__(request, "_unknown_client_fields", tuple(names))
        return request

    def reject_unknown_parameters(self, provider: str):
        names = getattr(self, "_unknown_client_fields", ())
        if names:
            from app.core.errors import RouterException, ErrorCategory
            name = str(names[0])[:100]
            if any(not (c.isascii() and (c.isalnum() or c in "_.[]")) for c in name):
                name = "unknown field"
            raise RouterException(f"{provider} does not support parameter: {name}", ErrorCategory.INVALID_REQUEST, status_code=400)

    def get_effective_max_tokens(self) -> Optional[int]:
        return self.max_completion_tokens if self.max_completion_tokens is not None else self.max_tokens

    def get_effective_reasoning_effort(self) -> Optional[str]:
        """
        Returns the unified reasoning effort ('low', 'medium', 'high', 'minimal', 'max', 'none', etc.)
        extracted from reasoning_effort, reasoning.effort, or thinking.
        """
        if self.reasoning_effort:
            return self.reasoning_effort
        if self.reasoning and isinstance(self.reasoning, dict):
            if "effort" in self.reasoning:
                return str(self.reasoning["effort"])
        if self.thinking and isinstance(self.thinking, dict):
            t_type = self.thinking.get("type")
            if t_type == "disabled":
                return "none"
            budget = self.thinking.get("budget_tokens")
            if budget:
                if budget <= 2048:
                    return "low"
                elif budget <= 8192:
                    return "medium"
                else:
                    return "high"
        return None

    def get_effective_thinking_budget(self) -> Optional[int]:
        """
        Returns token budget for Anthropic / Gemini thinking APIs.
        """
        if self.thinking and isinstance(self.thinking, dict):
            budget = self.thinking.get("budget_tokens")
            if budget:
                return int(budget)
        if self.reasoning and isinstance(self.reasoning, dict):
            max_t = self.reasoning.get("max_tokens")
            if max_t:
                return int(max_t)
        effort = self.get_effective_reasoning_effort()
        if effort:
            if effort.isdigit():
                return int(effort)
            eff_lower = effort.lower()
            if eff_lower in ("off", "none", "disabled"):
                return 0
            budget_map = {
                "minimal": 1024,
                "low": 1024,
                "medium": 4096,
                "high": 16384,
                "xhigh": 24576,
                "max": 32000,
            }
            return budget_map.get(eff_lower, 4096)
        return None

class UsageInfo(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    prompt_tokens_details: dict[str, int | dict[str, int] | None] | None = None
    completion_tokens_details: Optional[Dict[str, Optional[int]]] = None

    @field_validator("prompt_tokens_details")
    @classmethod
    def validate_prompt_details(cls, details):
        for key, value in (details or {}).items():
            if isinstance(value, dict) and key != "cache_write_tokens_details":
                raise ValueError("Only cache_write_tokens_details may contain nested token counts")
        return details

class ChatCompletionChoice(BaseModel):
    index: int = 0
    message: ChatMessage
    finish_reason: Optional[str] = "stop"

class ChatCompletionResponse(BaseModel):
    id: str = Field(default_factory=lambda: f"chatcmpl-{uuid.uuid4().hex}")
    object: str = "chat.completion"
    created: int = Field(default_factory=lambda: int(time.time()))
    model: str
    choices: List[ChatCompletionChoice]
    usage: Optional[UsageInfo] = None
    system_fingerprint: Optional[str] = None

class ChatCompletionChunkDelta(BaseModel):
    role: Optional[str] = None
    content: Optional[str] = None
    reasoning_content: Optional[str] = None
    reasoning_details: Optional[List[Dict[str, Any]]] = None
    tool_calls: Optional[List[Dict[str, Any]]] = None

class ChatCompletionChunkChoice(BaseModel):
    index: int = 0
    delta: ChatCompletionChunkDelta
    finish_reason: Optional[str] = None

class ChatCompletionChunk(BaseModel):
    id: str = Field(default_factory=lambda: f"chatcmpl-{uuid.uuid4().hex}")
    object: str = "chat.completion.chunk"
    created: int = Field(default_factory=lambda: int(time.time()))
    model: str
    choices: List[ChatCompletionChunkChoice]
    usage: Optional[UsageInfo] = None
