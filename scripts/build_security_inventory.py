#!/usr/bin/env python3
"""Combine CI scanner JSON reports into the dashboard's importable issue array."""

from __future__ import annotations

import json
import re
from html import unescape
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
issues: list[dict[str, Any]] = []


def read_json(name: str) -> Any:
    path = ROOT / name
    if not path.is_file() or path.stat().st_size == 0:
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def add(
    *, scanner: str, identifier: str, title: str, severity: str,
    category: str, description: str = "", package: str = "",
    file: str = "", url: str = "", fix_available: bool | None = False,
    fixed_version: str = "",
) -> None:
    issue = {
        "id": f"{scanner}:{identifier}",
        "title": title or identifier or "Security finding",
        "severity": severity.lower() if severity else "medium",
        "status": "open",
        "category": category,
        "tool": scanner,
        "description": description,
        "packageName": package,
        "file": file,
        "url": url,
    }
    if fix_available is not None:
        issue["fixAvailable"] = fix_available
        issue["fixedVersion"] = fixed_version
    issues.append(issue)


def parse_npm_audit() -> None:
    report = read_json("npm-audit.json") or {}
    for package, vulnerability in (report.get("vulnerabilities") or {}).items():
        severity = vulnerability.get("severity", "medium")
        for index, advisory in enumerate(vulnerability.get("via") or []):
            if isinstance(advisory, str):
                title, url = f"Vulnerable dependency: {package}", ""
                description = advisory
                identifier = f"{package}-{index + 1}"
            else:
                title = advisory.get("title") or f"Vulnerable dependency: {package}"
                url = advisory.get("url", "")
                description = advisory.get("range", "")
                identifier = advisory.get("source") or advisory.get("name") or f"{package}-{index + 1}"
            add(scanner="npm audit", identifier=str(identifier), title=title,
                severity=severity, category="Dependency", description=description,
                package=package, url=url,
                fix_available=bool(vulnerability.get("fixAvailable")))


def parse_semgrep() -> None:
    report = read_json("semgrep.json") or {}
    for result in report.get("results") or []:
        extra = result.get("extra") or {}
        metadata = extra.get("metadata") or {}
        severity = metadata.get("severity") or extra.get("severity", "medium")
        path = result.get("path", "")
        line = (result.get("start") or {}).get("line")
        add(scanner="Semgrep", identifier=result.get("check_id", "finding"),
            title=extra.get("message") or result.get("check_id", "Code finding"),
            severity=severity, category="Code scanning",
            description=extra.get("lines", ""),
            file=f"{path}:{line}" if line else path,
            url=metadata.get("source") or "")


def parse_gitleaks() -> None:
    report = read_json("gitleaks.json") or []
    if not isinstance(report, list):
        return
    for result in report:
        file = result.get("File", "")
        line = result.get("StartLine")
        add(scanner="Gitleaks", identifier=result.get("Fingerprint") or result.get("RuleID", "secret"),
            title=result.get("Description") or "Potential secret detected",
            severity="high", category="Secret scanning",
            description=result.get("RuleID", ""),
            file=f"{file}:{line}" if line else file)


def parse_trivy(name: str, category: str) -> None:
    report = read_json(name) or {}
    for result in report.get("Results") or []:
        target = result.get("Target", "")
        for vulnerability in result.get("Vulnerabilities") or []:
            package = vulnerability.get("PkgName", "")
            identifier = vulnerability.get("VulnerabilityID", package or "vulnerability")
            add(scanner="Trivy", identifier=f"{category}:{identifier}:{package}",
                title=vulnerability.get("Title") or f"{identifier} in {package}",
                severity=vulnerability.get("Severity", "medium"),
                category=category, description=vulnerability.get("Description", ""),
                package=package, file=target, url=vulnerability.get("PrimaryURL", ""),
                fix_available=bool(vulnerability.get("FixedVersion")),
                fixed_version=vulnerability.get("FixedVersion", ""))
        for misconfiguration in result.get("Misconfigurations") or []:
            add(scanner="Trivy", identifier=f"{category}:{misconfiguration.get('ID', 'misconfiguration')}:{target}",
                title=misconfiguration.get("Title") or "Configuration finding",
                severity=misconfiguration.get("Severity", "medium"),
                category="Configuration", description=misconfiguration.get("Message", ""),
                file=target, url=misconfiguration.get("PrimaryURL", ""),
                fix_available=bool(misconfiguration.get("Resolution")))


def parse_zap() -> None:
    report = read_json("report_json.json") or {}
    sites = report.get("site") or []
    if isinstance(sites, dict):
        sites = [sites]

    severity_by_risk = {"0": "info", "1": "low", "2": "medium", "3": "high", "4": "critical"}
    for site in sites:
        for alert in site.get("alerts") or []:
            risk_code = str(alert.get("riskcode", ""))
            risk_desc = str(alert.get("riskdesc", ""))
            severity = severity_by_risk.get(risk_code)
            if severity is None:
                risk = risk_desc.split(" ", 1)[0].lower()
                severity = risk if risk in {"critical", "high", "medium", "low", "info"} else "medium"

            instances = alert.get("instances") or [{}]
            for instance in instances:
                uri = instance.get("uri", "")
                method = instance.get("method", "")
                parameter = instance.get("param", "")
                details = [alert.get("desc", ""), alert.get("solution", "")]
                if instance.get("evidence"):
                    details.append(f"Evidence: {instance['evidence']}")
                if method or parameter:
                    details.append("Request: " + " ".join(part for part in [method, parameter] if part))
                if alert.get("cweid"):
                    details.append(f"CWE: {alert['cweid']}")
                if alert.get("reference"):
                    details.append(f"References: {alert['reference']}")

                plugin_id = alert.get("pluginId") or alert.get("id") or "alert"
                identifier = ":".join(str(part) for part in [plugin_id, uri, parameter or instance.get("id")] if part)
                add(scanner="OWASP ZAP", identifier=identifier,
                    title=alert.get("alert") or "Dynamic security finding",
                    severity=severity, category="Dynamic application security testing",
                    description="\n\n".join(
                        " ".join(unescape(re.sub(r"<[^>]+>", " ", str(detail))).split())
                        for detail in details if detail
                    ),
                    url=uri, fix_available=None)


parse_npm_audit()
parse_semgrep()
parse_gitleaks()
parse_trivy("trivy-fs.json", "Repository dependency")
parse_trivy("trivy-image.json", "Container image")
parse_zap()

output = ROOT / "security-findings.json"
output.write_text(json.dumps(issues, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
high_or_critical = [issue for issue in issues if issue["severity"] in {"critical", "high"}]
blocking = [issue for issue in high_or_critical if issue["tool"] != "Trivy" or issue["fixAvailable"]]
unfixed = len(high_or_critical) - len(blocking)
print(f"Wrote {len(issues)} findings ({len(blocking)} actionable critical/high, {unfixed} critical/high without a known fix) to {output.name}")
if unfixed:
    print(f"::warning::{unfixed} critical/high findings have no scanner-provided fix; they remain in the downloadable inventory for triage.")
if blocking:
    raise SystemExit(1)
