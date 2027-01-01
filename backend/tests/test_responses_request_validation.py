import pytest

from app.schemas.chat import ResponsesRequest


def request(items, **extra):
    return ResponsesRequest(model="m", input=items, **extra)


def test_rejects_unstored_continuation_and_storage():
    for extra in ({"previous_response_id": "resp_1"}, {"conversation": "conv_1"},
                  {"background": True}, {"store": True}):
        with pytest.raises(ValueError):
            request([{"role": "user", "content": "hi"}], **extra).to_chat_request()
    assert request([{"role": "user", "content": "hi"}], store=False).to_chat_request().messages


def test_tool_outputs_must_match_unique_preceding_calls():
    call = {"type": "function_call", "call_id": "call_1", "name": "lookup", "arguments": "{}"}
    output = {"type": "function_call_output", "call_id": "call_1", "output": "result"}
    messages = request([{"role": "user", "content": "hi"}, call, output]).to_chat_request().messages
    assert any(message.role == "tool" and message.tool_call_id == "call_1" for message in messages)
    for items in ([output], [call, call], [call, output, output]):
        with pytest.raises(ValueError):
            request(items).to_chat_request()
    with pytest.raises((ValueError, KeyError)):
        request([{"type": "function_call", "call_id": "c"}]).to_chat_request()
