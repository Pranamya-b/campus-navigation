import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent
MAX_REQUEST_BYTES = 12_000
MAX_MESSAGE_LENGTH = 1_000


def load_dotenv(path):
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return

    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        name, value = stripped.split("=", 1)
        name = name.strip()
        if name not in ("OPENAI_API_KEY", "OPENAI_MODEL"):
            continue

        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if value:
            os.environ.setdefault(name, value)


load_dotenv(ROOT / ".env")


class CampusGuideHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        if self.path != "/api/assistant":
            self.send_error(404, "Not found")
            return

        api_key = os.environ.get("OPENAI_API_KEY")
        if not api_key:
            self.send_json(503, {
                "error": "AI is not configured. Add OPENAI_API_KEY to the project's .env file, then restart python server.py."
            })
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, {"error": "Invalid request size."})
            return

        if content_length <= 0 or content_length > MAX_REQUEST_BYTES:
            self.send_json(413, {"error": "Message is empty or too long."})
            return

        try:
            payload = json.loads(self.rfile.read(content_length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json(400, {"error": "Request must contain valid JSON."})
            return

        message = payload.get("message") if isinstance(payload, dict) else None
        if not isinstance(message, str) or not message.strip() or len(message) > MAX_MESSAGE_LENGTH:
            self.send_json(400, {"error": "Enter a message of 1,000 characters or fewer."})
            return

        history = payload.get("history", [])
        if not isinstance(history, list):
            self.send_json(400, {"error": "Conversation history must be a list."})
            return

        safe_history = []
        for item in history[-8:]:
            if not isinstance(item, dict):
                self.send_json(400, {"error": "Conversation history contains an invalid entry."})
                return
            role = item.get("role")
            content = item.get("content")
            if role not in ("user", "assistant") or not isinstance(content, str) or len(content) > MAX_MESSAGE_LENGTH:
                self.send_json(400, {"error": "Conversation history contains an invalid entry."})
                return
            safe_history.append({"role": role, "content": content})

        try:
            campus_data = json.loads((ROOT / "data" / "campus_data.json").read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            self.send_json(500, {"error": "Campus location data could not be loaded."})
            return

        try:
            indoor_data = json.loads(
                (ROOT / "data" / "indoor_ground_floor.json").read_text(encoding="utf-8")
            )
        except (OSError, json.JSONDecodeError):
            self.send_json(500, {"error": "Ground-floor indoor navigation data could not be loaded."})
            return

        try:
            first_floor_data = json.loads(
                (ROOT / "data" / "indoor_first_floor.json").read_text(encoding="utf-8")
            )
        except (OSError, json.JSONDecodeError):
            self.send_json(500, {"error": "First-floor indoor navigation data could not be loaded."})
            return

        try:
            second_floor_data = json.loads(
                (ROOT / "data" / "indoor_second_floor.json").read_text(encoding="utf-8")
            )
        except (OSError, json.JSONDecodeError):
            self.send_json(500, {"error": "Second-floor indoor navigation data could not be loaded."})
            return

        location_context = {
            "routes": [
                {
                    key: route.get(key)
                    for key in ("fromId", "toId", "steps", "verified")
                    if key in route
                }
                for route in campus_data.get("routes", [])
                if isinstance(route, dict)
            ],
            "buildings": [
                {
                    key: place.get(key)
                    for key in ("id", "name", "type", "entranceNote", "hours", "status", "verified")
                    if key in place
                }
                for place in campus_data.get("buildings", [])
                if isinstance(place, dict)
            ],
            "rooms": [
                {
                    key: room.get(key)
                    for key in (
                        "id", "name", "roomNumber", "buildingId", "floorLabel",
                        "department", "instructions", "verified"
                    )
                    if key in room
                }
                for room in campus_data.get("rooms", [])
                if isinstance(room, dict)
            ],
            "indoor_ground_floor": indoor_data,
            "indoor_first_floor": first_floor_data,
            "indoor_second_floor": second_floor_data,
        }

        system_message = (
            "You are CampusGuide, a concise VCET indoor navigation assistant for the ground, first, and second floors. "
            "The user must tell you their starting location and destination; never claim to track their location. "
            "Use only the supplied indoor floor data for indoor directions. Do not invent paths, turns, distances, "
            "entrances, floor changes, or room locations. "
            "If the starting point or destination is missing or ambiguous, ask a short follow-up question. "
            "Follow navigationGraph edges through corridor nodes; never jump directly from one room to another. "
            "For a trip between floors, use only a listed floorConnections entry. The lift connects all mapped floors, "
            "and the second-floor stairs to the first floor are linked to the mapped first-floor stairs-to-next-floor landing. "
            "Explain when a staircase alignment is inferred and still needs on-site confirmation. "
            "Do not use edges with status unverified. If a route uses site-reported edges, clearly say it is provisional "
            "and requires on-site confirmation. If no graph path exists, say directions are not available yet. "
            "Do not estimate distances, walking times, or accessibility when the data is null or unverified. "
            "Treat locations with status unverified as not confirmed. Be friendly and brief.\n\n"
            "Campus location data:\n" + json.dumps(location_context, ensure_ascii=False)
        )

        request_body = json.dumps({
            "model": os.environ.get("OPENAI_MODEL", "gpt-4o-mini"),
            "messages": [
                {"role": "system", "content": system_message},
                *safe_history,
                {"role": "user", "content": message.strip()},
            ],
            "temperature": 0.2,
            "max_tokens": 300,
        }).encode("utf-8")
        request = Request(
            "https://api.openai.com/v1/chat/completions",
            data=request_body,
            headers={
                "Authorization": "Bearer " + api_key,
                "Content-Type": "application/json",
            },
            method="POST",
        )

        try:
            with urlopen(request, timeout=30) as response:
                result = json.loads(response.read())
        except HTTPError as error:
            if error.code == 401:
                message = "The API key is invalid or unauthorized. Check OPENAI_API_KEY in .env."
            elif error.code == 403:
                message = "The API account lacks access to this model. Check its permissions and billing."
            elif error.code == 404:
                message = "The configured model was not found. Check OPENAI_MODEL in .env."
            elif error.code == 429:
                message = "The API rate limit or usage quota was reached. Check the API account's limits and billing."
            elif error.code >= 500:
                message = "The AI provider is temporarily unavailable. Please try again."
            else:
                message = "The AI provider rejected the request (HTTP {}).".format(error.code)
            self.send_json(502, {
                "error": message
            })
            return
        except (URLError, TimeoutError):
            self.send_json(502, {"error": "The AI service could not be reached. Please try again."})
            return
        except (json.JSONDecodeError, KeyError, TypeError):
            self.send_json(502, {"error": "The AI service returned an invalid response."})
            return

        try:
            reply = result["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError):
            self.send_json(502, {"error": "The AI service returned an invalid response."})
            return

        if not isinstance(reply, str) or not reply.strip():
            self.send_json(502, {"error": "The AI service returned an empty answer."})
            return

        self.send_json(200, {"reply": reply.strip()})

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    print("CampusGuide is available at http://{}:{}/map.html".format(host, port))
    ThreadingHTTPServer((host, port), CampusGuideHandler).serve_forever()
