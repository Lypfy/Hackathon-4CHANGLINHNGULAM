import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


class ScanApiTest(unittest.TestCase):
    def test_sample_cases(self) -> None:
        sample_path = Path(__file__).resolve().parents[2] / "samples" / "text.json"
        cases = json.loads(sample_path.read_text(encoding="utf-8"))

        with TestClient(app) as client:
            for case in cases:
                with self.subTest(case=case["id"]):
                    response = client.post("/api/v1/scans", json={"text": case["text"]})
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json()["risk"], case["expected_risk"])

    def test_health(self) -> None:
        with TestClient(app) as client:
            self.assertEqual(client.get("/health").json(), {"status": "ok"})


if __name__ == "__main__":
    unittest.main()
