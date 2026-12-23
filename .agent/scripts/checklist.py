#!/usr/bin/env python3
"""Run the GD repository checks in priority order."""

import argparse
import json
from pathlib import Path
import subprocess
import sys


def run_check(name, command, project):
    print(f"\n{name}", flush=True)
    try:
        result = subprocess.run(
            command, cwd=project, capture_output=True, text=True,
            errors="replace", timeout=300,
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        print(f"  FALHOU: {error}")
        return False

    if name == "Segurança" and result.returncode == 0:
        try:
            summary = json.loads(result.stdout)["summary"]
            print(f"  {summary['overall_status']} ({summary['total_findings']} achados)")
        except (ValueError, KeyError, TypeError):
            print("  FALHOU: relatório de segurança inválido")
            return False
        return True

    if result.returncode:
        print(f"  FALHOU (código {result.returncode})")
        if name != "Segurança":
            print((result.stderr.strip() or result.stdout.strip())[:1500])
        return False

    print("  OK")
    return True


def main():
    parser = argparse.ArgumentParser(description="Checklist de validação do GD")
    parser.add_argument("project", type=Path, help="Raiz do GD")
    parser.add_argument("--url", help="URL para Lighthouse e Playwright")
    parser.add_argument("--skip-performance", action="store_true", help="Ignora os checks de URL")
    args = parser.parse_args()
    project = args.project.resolve()
    if not (project / "package.json").is_file():
        parser.error(f"package.json não encontrado em {project}")

    check_dir = Path(__file__).resolve().parent / "checks"
    app_source = str(project / "src")
    checks = [
        ("Segurança", [sys.executable, str(check_dir / "security_scan.py"), str(project)]),
        ("Lint", ["npm", "run", "lint"]),
        ("Tipos", ["npx", "--no-install", "tsc", "--noEmit"]),
        ("Testes", ["npm", "test"]),
        ("Schema", [sys.executable, str(check_dir / "schema_validator.py"), str(project)]),
        ("UX", [sys.executable, str(check_dir / "ux_audit.py"), app_source]),
        ("SEO", [sys.executable, str(check_dir / "seo_checker.py"), app_source]),
    ]
    if args.url and not args.skip_performance:
        checks.extend([
            ("Lighthouse", [sys.executable, str(check_dir / "lighthouse_audit.py"), args.url]),
            ("Playwright", [sys.executable, str(check_dir / "playwright_runner.py"), args.url]),
        ])

    results = [run_check(name, command, project) for name, command in checks]
    print(f"\n{sum(results)}/{len(results)} verificações passaram.")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
