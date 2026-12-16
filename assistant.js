(() => {
  const toggleButton = document.getElementById("assistant-toggle");
  const closeButton = document.getElementById("assistant-close");
  const panel = document.getElementById("assistant-panel");
  const form = document.getElementById("assistant-form");
  const input = document.getElementById("assistant-input");
  const messages = document.getElementById("assistant-messages");
  const sendButton = form.querySelector("button[type='submit']");
  const conversation = [];

  function setPanelOpen(isOpen) {
    panel.hidden = !isOpen;
    toggleButton.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) input.focus();
  }

  function addMessage(text, kind) {
    const message = document.createElement("p");
    message.className = `assistant-message ${kind}`;
    message.textContent = text;
    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;
  }

  toggleButton.addEventListener("click", () => setPanelOpen(panel.hidden));
  closeButton.addEventListener("click", () => setPanelOpen(false));
  addMessage(
    "Tell me your starting point and destination on the ground, first, or second floor. For example: “I’m at the main entrance. How do I reach the Energy Conservation Laboratory?”",
    "assistant"
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message) return;

    addMessage(message, "user");
    input.value = "";
    input.disabled = true;
    sendButton.disabled = true;
    sendButton.textContent = "…";

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message,
          history: conversation.slice(-8)
        })
      });
      const responseText = await response.text();
      let result;
      try {
        result = responseText ? JSON.parse(responseText) : null;
      } catch {
        result = null;
      }

      if (!result || typeof result !== "object") {
        throw new Error(
          "The assistant server returned an invalid response. Run `python server.py` and open http://127.0.0.1:8000/indoor-navigation.html."
        );
      }
      if (!response.ok) {
        throw new Error(result.error || "The assistant could not answer.");
      }
      if (typeof result.reply !== "string" || !result.reply.trim()) {
        throw new Error("The assistant server did not return an answer.");
      }

      addMessage(result.reply, "assistant");
      conversation.push(
        { role: "user", content: message },
        { role: "assistant", content: result.reply }
      );
    } catch (error) {
      const errorMessage = error instanceof TypeError
        ? "Could not reach the assistant server. Run `python server.py` and open http://127.0.0.1:8000/indoor-navigation.html."
        : error instanceof Error ? error.message : "The assistant request failed.";
      addMessage(errorMessage, "error");
    } finally {
      input.disabled = false;
      sendButton.disabled = false;
      sendButton.textContent = "Send";
      input.focus();
    }
  });
})();
