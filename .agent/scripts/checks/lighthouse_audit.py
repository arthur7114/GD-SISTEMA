#!/usr/bin/env python3
"""
Skill: performance-profiling
Script: lighthouse_audit.py
Purpose: Run Lighthouse performance audit on a URL
Usage: python lighthouse_audit.py https://example.com
Output: JSON with performance scores
Note: Requires lighthouse CLI (npm install -g lighthouse)
"""
import subprocess
import json
import sys
from pathlib import Path
import tempfile

def run_lighthouse(url: str) -> dict:
    """Run Lighthouse audit on URL."""
    try:
        with tempfile.TemporaryDirectory() as directory:
            output_path = Path(directory) / "lighthouse.json"
            result = subprocess.run(
                [
                    "lighthouse", url, "--output=json", f"--output-path={output_path}",
                    "--chrome-flags=--headless",
                    "--only-categories=performance,accessibility,best-practices,seo",
                ],
                capture_output=True, text=True, timeout=120,
            )
            if result.returncode or not output_path.is_file():
                return {"error": "Lighthouse failed to generate report", "stderr": result.stderr[:500]}
            report = json.loads(output_path.read_text(encoding="utf-8"))
    except subprocess.TimeoutExpired:
        return {"error": "Lighthouse audit timed out"}
    except FileNotFoundError:
        return {"error": "Lighthouse CLI not found. Install with: npm install -g lighthouse"}
    except json.JSONDecodeError:
        return {"error": "Lighthouse returned an invalid JSON report"}

    categories = report.get("categories")
    if not categories:
        return {"error": "Lighthouse report has no audit scores"}
    return {
        "url": url,
        "scores": {
            name: int((categories.get(category, {}).get("score") or 0) * 100)
            for name, category in (
                ("performance", "performance"),
                ("accessibility", "accessibility"),
                ("best_practices", "best-practices"),
                ("seo", "seo"),
            )
        },
        "summary": get_summary(categories),
    }

def get_summary(categories: dict) -> str:
    """Generate summary based on scores."""
    perf = (categories.get("performance", {}).get("score") or 0) * 100
    if perf >= 90:
        return "[OK] Excellent performance"
    elif perf >= 50:
        return "[!] Needs improvement"
    else:
        return "[X] Poor performance"

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: python lighthouse_audit.py <url>"}))
        sys.exit(1)
    
    result = run_lighthouse(sys.argv[1])
    print(json.dumps(result, indent=2))
    sys.exit(1 if "error" in result else 0)
