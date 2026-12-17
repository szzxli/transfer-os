"""拉取 UC Santa Barbara、UC Riverside、UC Merced 的 articulation 报告。

与 batch_fetch_v4.py 同一深度：coverage.json 里的 50 所社区大学 × 同一组专业关键词
（computer science, business administration, psychology, biology, economics, data science）。
关键词是子串匹配，所以同一词会带上强调方向（emphasis）和辅修，和现有六校的打包方式一致。

学年：主学年 77 = 2026-2027（/api/AcademicYears，fallYear 2026，2026-12-16 实测）。
该学年 0 份时再试 76 = 2025-2026。2027-2028（year 78）在本次实测中三校都是 0 份，不用。

学校 ID 不写死在请求里：每次开跑都用 /api/institutions 的当前名称核对
（2026-12-16 实测：UCSB 128、UCR 46、UCM 144）。名称对不上就停，不猜 ID。

合规：单进程、请求间隔 >= 2 秒、识别性 UA、只读公开接口。
结果存 data/raw/assist_*.json（gitignored）。文件名带内容哈希，避免长专业名截断后互相覆盖。

用法：
    python3 scrapers/batch_fetch_v5.py
    python3 scrapers/batch_fetch_v5.py --resume
    python3 scrapers/batch_fetch_v5.py --sample
"""
import argparse
import hashlib
import json
import re
import sys
import time
import warnings
from pathlib import Path

warnings.filterwarnings("ignore", message="Unverified HTTPS request")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assist

ROOT = Path(__file__).resolve().parent.parent
COVERAGE = ROOT / "mobile" / "www" / "coverage.json"
PROGRESS = assist.DATA_RAW / "batch_fetch_v5_progress.jsonl"

# 显示名（与现有 ARTIC_DATA 的 "UC Davis" / "UC Santa Cruz" 一致）-> ASSIST 正式名
TARGETS = {
    "UC Santa Barbara": "University of California, Santa Barbara",
    "UC Riverside": "University of California, Riverside",
    "UC Merced": "University of California, Merced",
}
PRIMARY_YEAR = (77, "2026-2027")
ALT_YEAR = (76, "2025-2026")
DEFAULT_MAJORS = [
    "computer science",
    "business administration",
    "psychology",
    "biology",
    "economics",
    "data science",
]

assist.REQUEST_DELAY = 2.5


def call_with_backoff(label, fn, tries=5):
    """429 时拉长间隔再试。其他错误交给调用方。"""
    for attempt in range(tries):
        try:
            return fn()
        except Exception as e:
            if "429" not in str(e) and "Too Many Requests" not in str(e):
                raise
            wait = 20 * (attempt + 1)
            print(f"[429] {label}: sleep {wait}s ({attempt + 1}/{tries})", file=sys.stderr)
            time.sleep(wait)
    raise RuntimeError(f"still rate-limited: {label}")


def visible_names(inst: dict) -> list:
    """当前目录里看得到的名称。hideInList 的是历史别名（例如 Compton 曾经叫 El Camino）。"""
    return [
        n for n in (inst.get("names") or [])
        if isinstance(n, dict) and n.get("name") and not n.get("hideInList")
    ]


def resolve_ids(session):
    """用 /api/institutions 的可见名称精确匹配。对不上就停，不猜 ID。"""
    items = session.get(
        assist.BASE + "/api/institutions", timeout=assist.TIMEOUT, verify=False
    ).json()
    colleges = json.loads(COVERAGE.read_text(encoding="utf-8"))["colleges"]
    cc_ids = {}
    missing = []
    ambiguous = []
    for name in colleges:
        hits = []
        for it in items:
            if not it.get("isCommunityCollege"):
                continue
            if any(n["name"] == name for n in visible_names(it)):
                hits.append(it["id"])
        if len(hits) == 1:
            cc_ids[name] = hits[0]
        elif not hits:
            missing.append(name)
        else:
            ambiguous.append(f"{name} -> {hits}")
    if missing or ambiguous:
        raise SystemExit(
            "ASSIST 机构名对不上，未猜测 ID. missing="
            + ", ".join(missing)
            + " ambiguous="
            + "; ".join(ambiguous)
        )
    target_ids = {}
    for label, official in TARGETS.items():
        hits = [
            it["id"] for it in items
            if not it.get("isCommunityCollege")
            and any(n["name"] == official for n in visible_names(it))
        ]
        if len(hits) != 1:
            raise SystemExit(f"ASSIST 找不到唯一的 {official}: {hits}")
        target_ids[label] = hits[0]
    return cc_ids, target_ids


def fresh_session():
    return assist.new_xsrf_session()


def list_for(session, sending_id, receiving_id, year_id):
    data = call_with_backoff(
        f"list {sending_id}->{receiving_id} year {year_id}",
        lambda: assist.list_agreements(
            session,
            receiving_id=receiving_id,
            sending_id=sending_id,
            academic_year_id=year_id,
        ),
    )
    return data.get("reports") or []


def find_reports(reports, keywords):
    taken = set()
    out = {kw: [] for kw in keywords}
    for r in reports:
        label = str(r.get("label") or "")
        low = label.lower()
        key = r.get("key")
        if not key or key in taken:
            continue
        for kw in keywords:
            if kw in low:
                out[kw].append(r)
                taken.add(key)
                break
    return out


def save_report(report: assist.ArticulationReport) -> Path:
    """长专业名不截断到互相覆盖。build-data.py 只认 assist_*.json 里的 report 字段。"""
    assist.DATA_RAW.mkdir(parents=True, exist_ok=True)
    ident = f"{report.cc_name}|{report.target_name}|{report.major}|{report.academic_year}"
    digest = hashlib.sha1(ident.encode("utf-8")).hexdigest()[:12]
    safe = lambda s: re.sub(r"[^A-Za-z0-9]+", "_", s).strip("_")[:24]
    path = (
        assist.DATA_RAW
        / f"assist_{safe(report.cc_name)}_{safe(report.target_name)}_{digest}_"
        f"{safe(report.academic_year)}.json"
    )
    payload = {
        "scraper": "transfer-os batch_fetch_v5.py",
        "note": "Raw scrape of a public ASSIST articulation agreement. Verify on assist.org.",
        "source": "https://www.assist.org/",
        "report": report.to_dict(),
    }
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def fetch_one(session, tag, cc, target, year_label, item):
    label = item.get("label") or ""
    try:
        payload = call_with_backoff(
            f"{tag} [{label}]",
            lambda: assist.fetch_agreement_json(session, item["key"]),
        )
    except Exception as e:
        print(f"[retry] {tag} [{label}]: {e}; new session", file=sys.stderr)
        session = fresh_session()
        payload = call_with_backoff(
            f"{tag} [{label}] retry",
            lambda: assist.fetch_agreement_json(session, item["key"]),
        )
    report = assist.ArticulationReport(
        cc_name=cc, target_name=target, major=label, academic_year=year_label,
    )
    assist.parse_agreement_json(payload, report)
    path = save_report(report)
    n_art = sum(1 for x in report.mappings if x.status == "articulated")
    print(
        f"[ok] {tag} [{label}] {year_label}: {len(report.mappings)} rows "
        f"({n_art} articulated) -> {path.name}",
        file=sys.stderr,
    )
    return session


def completed_combos():
    done = set()
    if not PROGRESS.exists():
        return done
    for line in PROGRESS.read_text(encoding="utf-8").splitlines():
        try:
            e = json.loads(line)
        except json.JSONDecodeError:
            continue
        if e.get("status") in ("ok", "no_reports"):
            done.add((e.get("cc"), e.get("target")))
    return done


def log_progress(entry):
    assist.DATA_RAW.mkdir(parents=True, exist_ok=True)
    with PROGRESS.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def run_combo(session, cc, target, sending_id, receiving_id, keywords):
    tag = f"{cc} -> {target}"
    year_id, year_label = PRIMARY_YEAR
    try:
        reports = list_for(session, sending_id, receiving_id, year_id)
    except Exception as e:
        print(f"[retry] {tag} list: {e}", file=sys.stderr)
        session = fresh_session()
        reports = list_for(session, sending_id, receiving_id, year_id)
    if not reports:
        alt_id, alt_label = ALT_YEAR
        print(f"[alt-year] {tag}: {year_label} empty, try {alt_label}", file=sys.stderr)
        try:
            reports = list_for(session, sending_id, receiving_id, alt_id)
        except Exception as e:
            print(f"[retry] {tag} alt list: {e}", file=sys.stderr)
            session = fresh_session()
            reports = list_for(session, sending_id, receiving_id, alt_id)
        if reports:
            year_label = alt_label
        else:
            print(f"[empty] {tag}: both years empty", file=sys.stderr)
            return session, 0, year_label, "no_reports"
    matches = find_reports(reports, keywords)
    n = 0
    for kw in keywords:
        for item in matches[kw]:
            session = fetch_one(session, tag, cc, target, year_label, item)
            n += 1
    return session, n, year_label, "ok"


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Fetch UCSB, UCR, and UCM articulation reports")
    ap.add_argument("--majors", default=",".join(DEFAULT_MAJORS))
    ap.add_argument("--sample", action="store_true", help="one college x three campuses")
    ap.add_argument("--resume", action="store_true")
    args = ap.parse_args(argv)
    keywords = [k.strip().lower() for k in args.majors.split(",") if k.strip()]
    if not keywords:
        print("no keywords", file=sys.stderr)
        return 2

    session = fresh_session()
    cc_ids, target_ids = resolve_ids(session)
    print(
        "[ids] " + ", ".join(f"{k}={v}" for k, v in target_ids.items()),
        file=sys.stderr,
    )
    matrix = [(cc, target) for cc in cc_ids for target in TARGETS]
    if args.sample:
        matrix = matrix[:3]
    if args.resume:
        done = completed_combos()
        before = len(matrix)
        matrix = [pair for pair in matrix if pair not in done]
        print(f"[resume] skip {before - len(matrix)}, left {len(matrix)}", file=sys.stderr)

    t0 = time.time()
    total = 0
    for i, (cc, target) in enumerate(matrix, 1):
        session, n, year_label, status = run_combo(
            session, cc, target, cc_ids[cc], target_ids[target], keywords,
        )
        total += n
        elapsed = time.time() - t0
        rate = elapsed / i
        eta = rate * (len(matrix) - i)
        print(
            f"[progress] {i}/{len(matrix)} {cc} -> {target}: {n} reports, "
            f"total {total}, eta {eta/60:.0f} min",
            file=sys.stderr,
        )
        log_progress({
            "cc": cc,
            "target": target,
            "year": year_label,
            "n": n,
            "status": status,
            "total": total,
            "ts": time.strftime("%Y-%m-%d %H:%M:%S"),
        })
    print(f"[done] {total} reports in {time.time() - t0:.0f}s", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
