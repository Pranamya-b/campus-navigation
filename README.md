# CampusGuide

## Run the indoor navigation assistant

The assistant uses the OpenAI Chat Completions API. The browser sends messages to the local Python server, which keeps the API key out of frontend code.

1. In PowerShell, create a local `.env` file:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Open `.env` and set `OPENAI_API_KEY` to your API key. Keep the key private; `.env` is ignored by Git.
3. In PowerShell, go to the project folder and start the server:

   ```powershell
   python server.py
   ```

4. Open <http://127.0.0.1:8000/indoor-navigation.html>. Keep the terminal running while using the page.

If port 8000 is already in use, start the server on another port:

```powershell
$env:PORT = "8010"
python server.py
```

Then open `http://127.0.0.1:8010/indoor-navigation.html`.

The default model is `gpt-4o-mini`. Set `OPENAI_MODEL` in `.env` if your API account uses a different available Chat Completions model. Installing a Python package is not required; the server uses Python's standard library.
