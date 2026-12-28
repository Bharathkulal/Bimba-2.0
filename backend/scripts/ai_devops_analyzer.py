"""
backend/scripts/ai_devops_analyzer.py
-------------------------------------
Controlled AI-assisted DevOps error analysis CLI for Bimba AI 2.0.

Safety guarantees:
  - Strict secret redaction (MongoDB URIs, Bearer JWTs, passwords, API keys,
    GitHub tokens, AWS keys, Render deploy hooks) BEFORE logging, saving, or AI calls.
  - Reuses the existing approved AI Gateway (`Gemini -> Groq -> OpenRouter`).
  - Advisory only: NEVER modifies source files, NEVER runs shell commands from AI output,
    NEVER commits to `main`, and NEVER touches databases or production settings.
  - Honest fallback: when AI providers are unconfigured or `--no-ai` is passed,
    reports `ai_status: "skipped"` with deterministic parsed findings.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.observability import redact_sensitive  # noqa: E402

MAX_EXCERPT_CHARS = 10000

# Additional CI/CD secret patterns beyond runtime observability redaction
_EXTRA_SECRET_PATTERNS: List[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b"), "[REDACTED_GH_TOKEN]"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"), "[REDACTED_GH_PAT]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[REDACTED_AWS_KEY]"),
    (re.compile(r"https://api\.render\.com/deploy/[^\s'\"`]+", re.IGNORECASE), "https://api.render.com/deploy/[REDACTED]"),
    (re.compile(r"(VERCEL_TOKEN|RENDER_DEPLOY_HOOK_URL|JWT_SECRET_KEY|CLOUDINARY_API_SECRET|SMTP_PASS)\s*[=:]\s*[^\s'\",]+", re.IGNORECASE), r"\1=[REDACTED]"),
]

# Error classification rules (deterministic, ordered by specificity)
_ERROR_CLASSIFIERS: List[tuple[str, re.Pattern[str]]] = [
    (
        "dependency_conflict",
        re.compile(
            r"ResolutionImpossible|ERESOLVE|ETARGET|No matching distribution found|"
            r"Could not find a version that satisfies|peer dependency conflict|"
            r"version .* was not found for Ubuntu",
            re.IGNORECASE,
        ),
    ),
    (
        "failing_pytest",
        re.compile(r"^\s*(FAILED|ERROR)\s+\S+\.py|ERROR collecting |pytest.*exit code 1", re.IGNORECASE | re.MULTILINE),
    ),
    (
        "failing_vitest",
        re.compile(r"FAIL\s+\S+\.(?:test|spec)\.[jt]sx?|Failed Suites|AssertionError:|TestingLibraryElementError", re.IGNORECASE),
    ),
    (
        "frontend_build_error",
        re.compile(r"vite:import-analysis|\[vite:.*\]|Rollup failed to resolve|BUILD_UTILS_SPAWN|Transform failed with", re.IGNORECASE),
    ),
    (
        "api_failure",
        re.compile(r"Disallowed CORS origin|ECONNREFUSED|HTTP (?:401|403|404|422|500|502|503|504)|status_code[=:]\s*5\d\d|Health check failed", re.IGNORECASE),
    ),
    (
        "backend_exception",
        re.compile(r"Traceback \(most recent call last\)|ModuleNotFoundError:|ImportError:|SyntaxError:|RuntimeError:|ValidationError:", re.IGNORECASE),
    ),
]

_SYSTEM_PROMPT = (
    "You are a Senior DevOps & Full-Stack Engineer performing advisory root-cause analysis "
    "for Bimba AI 2.0 (React 19 + Vite + Tailwind v4 frontend, FastAPI + MongoDB Atlas backend, "
    "Vercel + Render hosting, GitHub Actions CI). "
    "Analyze ONLY the redacted error evidence provided. Do NOT ask for secrets or invent facts. "
    "Respond strictly with a JSON object containing these keys:\n"
    "- summary: string (1-2 sentences)\n"
    "- probable_root_cause: string\n"
    "- explanation: string\n"
    "- affected_files: array of objects { \"path\": string, \"reason\": string }\n"
    "- proposed_patch: string (unified diff suggestion for human review only, or empty string if uncertain)\n"
    "- side_effects: array of strings\n"
    "- verification_steps: array of strings\n"
    "- confidence: \"low\" | \"medium\" | \"high\"\n"
)


def redact_for_ai(raw_text: str) -> str:
    """Apply runtime AND CI/CD secret redaction before any AI call or saved report."""
    cleaned = redact_sensitive(raw_text or "")
    for pattern, replacement in _EXTRA_SECRET_PATTERNS:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned


def classify_errors(redacted_text: str) -> List[str]:
    """Detect all matching error categories from redacted CI/app logs."""
    matched: List[str] = []
    for category, pattern in _ERROR_CLASSIFIERS:
        if pattern.search(redacted_text):
            matched.append(category)
    return matched or ["unclassified_failure"]


def parse_junit_failures(junit_path: Path) -> List[Dict[str, str]]:
    """Extract failing test cases from pytest or Vitest JUnit XML reports."""
    if not junit_path.exists():
        return []
    findings: List[Dict[str, str]] = []
    try:
        root = ET.parse(junit_path).getroot()
    except Exception:
        return []

    for tc in root.iter("testcase"):
        for tag in ("failure", "error"):
            node = tc.find(tag)
            if node is not None:
                classname = tc.attrib.get("classname", "")
                name = tc.attrib.get("name", "")
                msg = redact_for_ai(node.attrib.get("message", "") or "")
                detail = redact_for_ai((node.text or "").strip())[:800]
                findings.append({
                    "test": f"{classname}::{name}".strip(":"),
                    "type": tag,
                    "message": msg[:300],
                    "detail": detail,
                })
    return findings[:20]


def extract_relevant_excerpt(redacted_text: str, max_chars: int = MAX_EXCERPT_CHARS) -> str:
    """Keep error-heavy lines with small surrounding context, bounded for AI prompts."""
    lines = redacted_text.splitlines()
    if len(redacted_text) <= max_chars:
        return redacted_text

    hit_pattern = re.compile(
        r"error|fail|exception|traceback|assert|conflict|ERESOLVE|ResolutionImpossible|"
        r"ModuleNotFound|ImportError|SyntaxError|Disallowed CORS|ECONNREFUSED|not found",
        re.IGNORECASE,
    )
    selected_indices: set[int] = set()
    for idx, line in enumerate(lines):
        if hit_pattern.search(line):
            for near in range(max(0, idx - 2), min(len(lines), idx + 4)):
                selected_indices.add(near)

    if not selected_indices:
        # Fallback to tail of log where CI failures typically appear
        return redacted_text[-max_chars:]

    excerpt_lines = [lines[i] for i in sorted(selected_indices)]
    excerpt = "\n".join(excerpt_lines)
    if len(excerpt) > max_chars:
        return excerpt[-max_chars:]
    return excerpt


async def analyze_with_ai(
    excerpt: str,
    categories: List[str],
    junit_failures: List[Dict[str, str]],
    metadata: Dict[str, str],
) -> Dict[str, Any]:
    """Send ONLY redacted diagnostics through the approved AI Gateway."""
    from app.services.ai_service import AIGatewayUnavailableError, ai_gateway

    configured = [p for p in ai_gateway.get_configured_providers() if p.get("configured")]
    if not configured:
        return {
            "ai_status": "skipped",
            "ai_reason": "No AI gateway provider API keys configured in this environment.",
            "provider": None,
            "model": None,
            "analysis": None,
        }

    user_prompt = json.dumps(
        {
            "workflow": metadata.get("workflow", ""),
            "branch": metadata.get("branch", ""),
            "commit": metadata.get("sha", ""),
            "detected_categories": categories,
            "junit_failures": junit_failures,
            "redacted_log_excerpt": excerpt,
        },
        ensure_ascii=False,
    )

    try:
        parsed, result = await ai_gateway.generate_json(
            system_prompt=_SYSTEM_PROMPT,
            user_prompt=user_prompt,
        )
        # Re-redact AI output defensively before saving or displaying
        safe_analysis = {
            "summary": redact_for_ai(str(parsed.get("summary") or "")),
            "probable_root_cause": redact_for_ai(str(parsed.get("probable_root_cause") or "")),
            "explanation": redact_for_ai(str(parsed.get("explanation") or "")),
            "affected_files": [
                {
                    "path": redact_for_ai(str(item.get("path") or "")),
                    "reason": redact_for_ai(str(item.get("reason") or "")),
                }
                for item in (parsed.get("affected_files") or [])
                if isinstance(item, dict)
            ][:15],
            "proposed_patch": redact_for_ai(str(parsed.get("proposed_patch") or "")),
            "side_effects": [redact_for_ai(str(x)) for x in (parsed.get("side_effects") or [])][:10],
            "verification_steps": [redact_for_ai(str(x)) for x in (parsed.get("verification_steps") or [])][:10],
            "confidence": str(parsed.get("confidence") or "low").lower(),
        }
        if safe_analysis["confidence"] not in ("low", "medium", "high"):
            safe_analysis["confidence"] = "low"

        return {
            "ai_status": "completed",
            "ai_reason": None,
            "provider": result.provider,
            "model": result.model,
            "analysis": safe_analysis,
        }
    except AIGatewayUnavailableError as exc:
        return {
            "ai_status": "unavailable",
            "ai_reason": redact_for_ai(str(exc)),
            "provider": None,
            "model": None,
            "analysis": None,
        }
    except Exception as exc:
        return {
            "ai_status": "failed",
            "ai_reason": redact_for_ai(f"{type(exc).__name__}: {exc}"),
            "provider": None,
            "model": None,
            "analysis": None,
        }


def render_markdown_report(report: Dict[str, Any]) -> str:
    """Render a concise, review-ready Markdown report with explicit safety notices."""
    meta = report["metadata"]
    ai = report["ai"]
    lines: List[str] = [
        "# AI-Assisted DevOps Error Triage Report",
        "",
        "> **Safety Notice:** Advisory analysis only. Secrets were redacted prior to analysis. "
        "No source code was modified, no commands were executed, and human review + passing CI checks are required before merging any fix.",
        "",
        "## Context",
        f"- **Generated:** `{report['generated_at']}`",
        f"- **Workflow:** `{meta.get('workflow') or 'manual'}`",
        f"- **Branch:** `{meta.get('branch') or 'unknown'}`",
        f"- **Commit:** `{meta.get('sha') or 'unknown'}`",
        f"- **Detected Categories:** {', '.join(f'`{c}`' for c in report['categories'])}",
        f"- **AI Status:** `{ai['ai_status']}`"
        + (f" ({ai['provider']} / `{ai['model']}`)" if ai.get("provider") else ""),
        "",
    ]

    if report["junit_failures"]:
        lines += ["## Failing Tests (JUnit XML)", ""]
        for item in report["junit_failures"]:
            lines.append(f"- **`{item['test']}`** (`{item['type']}`): {item['message'] or 'See excerpt'}")
        lines.append("")

    if ai["ai_status"] == "completed" and ai.get("analysis"):
        a = ai["analysis"]
        lines += [
            "## AI Root-Cause Analysis",
            f"**Confidence:** `{a['confidence']}`",
            "",
            f"### Summary\n{a['summary']}",
            "",
            f"### Probable Root Cause\n{a['probable_root_cause']}",
            "",
            f"### Explanation\n{a['explanation']}",
            "",
        ]
        if a["affected_files"]:
            lines += ["### Suggested Affected Files", ""]
            for f in a["affected_files"]:
                lines.append(f"- `{f['path']}` — {f['reason']}")
            lines.append("")
        if a["proposed_patch"]:
            lines += [
                "### Proposed Patch (Not Applied — Human Review Required)",
                "",
                "```diff",
                a["proposed_patch"],
                "```",
                "",
            ]
        if a["side_effects"]:
            lines += ["### Potential Side Effects", ""]
            lines += [f"- {s}" for s in a["side_effects"]]
            lines.append("")
        if a["verification_steps"]:
            lines += ["### Recommended Verification Steps", ""]
            lines += [f"- [ ] {s}" for s in a["verification_steps"]]
            lines.append("")
    elif ai.get("ai_reason"):
        lines += [
            "## AI Analysis Status",
            f"AI analysis did not run: {ai['ai_reason']}",
            "",
        ]

    lines += [
        "## Redacted Log Excerpt",
        "",
        "```text",
        report["excerpt"][:4000],
        "```",
        "",
        "## Controlled Repair Checklist",
        "- [ ] Confirm root cause against source files.",
        "- [ ] Apply vetted fix manually on a dedicated `fix/...` branch.",
        "- [ ] Verify all automated CI checks (`Frontend CI` / `Backend CI`) pass.",
        "- [ ] Obtain human review before merging to `main`.",
    ]
    return "\n".join(lines) + "\n"


async def run_analysis(
    raw_log: str,
    junit_path: Optional[Path] = None,
    metadata: Optional[Dict[str, str]] = None,
    use_ai: bool = True,
) -> Dict[str, Any]:
    meta = metadata or {}
    redacted = redact_for_ai(raw_log)
    categories = classify_errors(redacted)
    junit_failures = parse_junit_failures(junit_path) if junit_path else []
    excerpt = extract_relevant_excerpt(redacted)

    if use_ai:
        ai_result = await analyze_with_ai(excerpt, categories, junit_failures, meta)
    else:
        ai_result = {
            "ai_status": "skipped",
            "ai_reason": "Disabled via --no-ai flag (deterministic diagnostics only).",
            "provider": None,
            "model": None,
            "analysis": None,
        }

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "metadata": meta,
        "categories": categories,
        "junit_failures": junit_failures,
        "excerpt": excerpt,
        "ai": ai_result,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze redacted CI/app failure logs safely.")
    parser.add_argument("--log-file", type=Path, help="Path to raw failure log file (defaults to stdin).")
    parser.add_argument("--junit-xml", type=Path, help="Optional path to JUnit XML test report.")
    parser.add_argument("--workflow-name", default="", help="GitHub workflow name.")
    parser.add_argument("--branch", default="", help="Git branch name.")
    parser.add_argument("--sha", default="", help="Git commit SHA.")
    parser.add_argument("--no-ai", action="store_true", help="Skip AI gateway call and run deterministic parsing only.")
    parser.add_argument("--output-md", type=Path, help="Write Markdown report to this path.")
    parser.add_argument("--output-json", type=Path, help="Write JSON report to this path.")
    args = parser.parse_args()

    if args.log_file:
        raw_log = args.log_file.read_text(encoding="utf-8", errors="replace")
    else:
        raw_log = sys.stdin.read()

    metadata = {
        "workflow": args.workflow_name,
        "branch": args.branch,
        "sha": args.sha,
    }
    report = asyncio.run(
        run_analysis(
            raw_log=raw_log,
            junit_path=args.junit_xml,
            metadata=metadata,
            use_ai=not args.no_ai,
        )
    )
    markdown = render_markdown_report(report)

    if args.output_json:
        args.output_json.parent.mkdir(parents=True, exist_ok=True)
        args.output_json.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    if args.output_md:
        args.output_md.parent.mkdir(parents=True, exist_ok=True)
        args.output_md.write_text(markdown, encoding="utf-8")
    else:
        sys.stdout.write(markdown)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
