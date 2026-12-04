"""批量拉取第四批 articulation 报告（P1c 数据扩展：50 CC x 6 UC）。

用法：
    cd scrapers && python3 batch_fetch_v4.py --majors "computer science,business administration,psychology,biology,economics,data science"
    cd scrapers && python3 batch_fetch_v4.py --sample   # 小样本试跑：1 所 CC x 1 所 UC

抓取矩阵：
  - 30 所新 CC x 6 所 UC（Berkeley/UCLA/UCSD/Davis/Irvine/Santa Cruz）
  - 20 所现有 CC x 3 所新 UC（Davis/Irvine/Santa Cruz）
  每所目标校用其实测确认的学年（见 data/new_uc_ids.txt）：
    UCB/UCSD/UCSC -> year 77 (2026-2027)；UCLA/UCD/UCI -> year 76 (2025-2026)
  某组合主学年返回 0 份时，换另一学年试一次（参考 UCLA 先例），
  两次都 0 才记为无数据。

合规：单进程、请求间隔 >= 2.5 秒、识别性 UA、只读公开接口。
XSRF 400 过期重建一次。/api/institutions 走 https://www.assist.org。
结果存 data/raw/（gitignored），日志 batch_fetch_v4_log.json。
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import assist

# 每所目标校的主学年（ID 均经 /api/institutions 实测确认）
TARGET_YEARS = {
    "UC Berkeley": (77, "2026-2027"),
    "UC San Diego": (77, "2026-2027"),
    "UC Santa Cruz": (77, "2026-2027"),
    "UCLA": (77, "2026-2027"),
    "UC Davis": (77, "2026-2027"),
    "UC Irvine": (77, "2026-2027"),
}
ALT_YEAR = {77: (76, "2025-2026"), 76: (77, "2026-2027")}

NEW_CCS = [
    "Mount San Antonio College",
    "Long Beach City College",
    "Cerritos College",
    "Rio Hondo College",
    "Glendale Community College",
    "Chaffey College",
    "Citrus College",
    "Riverside City College",
    "Moreno Valley College",
    "Norco College",
    "San Bernardino Valley College",
    "Crafton Hills College",
    "College of the Desert",
    "Southwestern College",
    "Grossmont College",
    "Cuyamaca College",
    "San Diego Mesa College",
    "Palomar College",
    "MiraCosta College",
    "Santiago Canyon College",
    "Los Angeles City College",
    "Los Angeles Valley College",
    "Los Angeles Pierce College",
    "East Los Angeles College",
    "West Los Angeles College",
    "Los Angeles Harbor College",
    "Los Angeles Mission College",
    "Antelope Valley College",
    "Ventura College",
    "Oxnard College",
]

EXISTING_20 = [
    "De Anza College",
    "Santa Monica College",
    "Diablo Valley College",
    "Orange Coast College",
    "Pasadena City College",
    "Berkeley City College",
    "College of Alameda",
    "Laney College",
    "Merritt College",
    "College of San Mateo",
    "Canada College",
    "Skyline College",
    "Cypress College",
    "Fullerton College",
    "Golden West College",
    "Irvine Valley College",
    "Foothill College",
    "Saddleback College",
    "Santa Barbara City College",
    "El Camino College",
]

NEW_UCS = ["UC Davis", "UC Irvine", "UC Santa Cruz"]
ALL_6 = ["UC Berkeley", "UCLA", "UC San Diego",
         "UC Davis", "UC Irvine", "UC Santa Cruz"]

DEFAULT_MAJORS = [
    "computer science",
    "business administration",
    "psychology",
    "biology",
    "economics",
    "data science",
]

# 合规：任务要求间隔 >= 2.5 秒
assist.REQUEST_DELAY = 2.5


def fresh_session():
    return assist.new_xsrf_session()


def list_for(session, sending_id, receiving_id, year_id):
    data = assist.list_agreements(
        session,
        receiving_id=receiving_id,
        sending_id=sending_id,
        academic_year_id=year_id,
    )
    return data.get("reports", []) or []


def find_reports(reports, keywords):
    taken = set()
    out = {}
    for kw in keywords:
        kw_l = kw.lower()
        matched = []
        for r in reports:
            key = r.get("key")
            if key in taken:
                continue
            if kw_l in str(r.get("label", "")).lower():
                matched.append(r)
                taken.add(key)
        out[kw] = matched
    return out


def fetch_one(session, tag, cc, target, year_label, m):
    label = m["label"]
    try:
        payload = assist.fetch_agreement_json(session, m["key"])
    except Exception:
        print(f"[retry] {tag} [{label}]: fetch 失败，重建会话", file=sys.stderr)
        session = fresh_session()
        payload = assist.fetch_agreement_json(session, m["key"])
    report = assist.ArticulationReport(
        cc_name=cc, target_name=target,
        major=label, academic_year=year_label)
    assist.parse_agreement_json(payload, report)
    path = assist.save_raw(report)
    n_art = sum(1 for x in report.mappings if x.status == "articulated")
    print(f"[ok] {tag} [{label}]: {len(report.mappings)} 行 "
          f"({n_art} articulated) -> {path.name}", file=sys.stderr)
    return ({"combo": tag, "major": label, "status": "ok",
             "year": year_label,
             "mappings": len(report.mappings),
             "articulated": n_art,
             "file": path.name}, session)


def run_combo(session, cc, target, keywords, log):
    """跑一个 CC x UC 组合。返回 (session, 抓取份数)。"""
    sending_id = assist.KNOWN_CCC_IDS[cc]
    receiving_id = assist.KNOWN_TARGET_IDS[target]
    year_id, year_label = TARGET_YEARS[target]
    tag = f"{cc} -> {target}"
    fetched = 0
    try:
        reports = list_for(session, sending_id, receiving_id, year_id)
    except Exception as e:
        print(f"[retry] {tag}: list 失败，重建会话 ({e})", file=sys.stderr)
        session = fresh_session()
        try:
            reports = list_for(session, sending_id, receiving_id, year_id)
        except Exception as e2:
            log.append({"combo": tag, "status": "list_failed",
                        "error": str(e2)[:120]})
            return session, 0
    # 主学年 0 份 -> 换另一学年试一次
    used_year_label = year_label
    if not reports:
        alt_id, alt_label = ALT_YEAR[year_id]
        print(f"[alt-year] {tag}: {year_label} 0 份，试 {alt_label}",
              file=sys.stderr)
        try:
            reports = list_for(session, sending_id, receiving_id, alt_id)
        except Exception as e:
            print(f"[retry] {tag}: alt list 失败，重建会话 ({e})",
                  file=sys.stderr)
            session = fresh_session()
            try:
                reports = list_for(session, sending_id, receiving_id, alt_id)
            except Exception as e2:
                log.append({"combo": tag, "status": "alt_list_failed",
                            "error": str(e2)[:120]})
                return session, 0
        if reports:
            used_year_label = alt_label
        else:
            log.append({"combo": tag, "status": "no_reports_both_years",
                        "years_tried": [year_label, alt_label]})
            print(f"[empty] {tag}: 两个学年都 0 份", file=sys.stderr)
            return session, 0

    matches = find_reports(reports, keywords)
    for kw in keywords:
        items = matches.get(kw, [])
        if not items:
            log.append({"combo": tag, "major": kw, "year": used_year_label,
                        "status": "skipped_no_match"})
            continue
        for m in items:
            entry, session = fetch_one(session, tag, cc, target,
                                       used_year_label, m)
            entry["keyword"] = kw
            log.append(entry)
            fetched += 1
    return session, fetched


def build_matrix():
    m = []
    for cc in NEW_CCS:
        for t in ALL_6:
            m.append((cc, t))
    for cc in EXISTING_20:
        for t in NEW_UCS:
            m.append((cc, t))
    return m


def load_completed(matrix):
    """断点续跑：跳过已按当前目标学年抓完的矩阵内组合。

    两个条件同时满足才算完成：
    1. 进度文件 batch_fetch_v4_progress.jsonl 里有该组合
       year == 当前目标学年且 n > 0 的记录（中途崩溃的组合
       没有进度记录，list 失败的组合 n == 0，都会重跑）；
    2. data/raw 里确有该组合目标学年的报告文件（主学年 0 份时
       alt-year 回退抓的旧学年报告不算完成，目标校发布新学年后
       续跑会自动补抓）。
    不限定抓取日期，跨天续跑同样有效；学年切换后旧记录自动失效。
    """
    valid = {(cc, t, TARGET_YEARS[t][1]) for (cc, t) in matrix}
    prog_done = set()
    prog_path = assist.DATA_RAW / "batch_fetch_v4_progress.jsonl"
    if prog_path.exists():
        for line in prog_path.read_text(encoding="utf-8").splitlines():
            try:
                e = json.loads(line)
            except Exception:
                continue
            if not e.get("n"):
                continue
            combo = e.get("combo", "")
            if " -> " not in combo:
                continue
            cc, target = combo.split(" -> ", 1)
            key = (cc, target, e.get("year"))
            if key in valid:
                prog_done.add(key)
    file_done = set()
    for p in assist.DATA_RAW.glob("assist_*.json"):
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            r = d.get("report", {})
            key = (r.get("cc_name"), r.get("target_name"),
                   r.get("academic_year"))
            if key in valid:
                file_done.add(key)
        except Exception:
            continue
    return prog_done & file_done


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="批量拉取第四批 articulation 报告")
    ap.add_argument("--majors", default=",".join(DEFAULT_MAJORS),
                    help="逗号分隔的专业关键词")
    ap.add_argument("--sample", action="store_true",
                    help="小样本试跑：只跑第 1 个组合")
    ap.add_argument("--resume", action="store_true",
                    help="断点续跑：跳过已按目标学年抓完的组合")
    args = ap.parse_args(argv)
    keywords = [k.strip().lower() for k in args.majors.split(",") if k.strip()]
    if not keywords:
        print("未指定专业关键词", file=sys.stderr)
        return 2

    matrix = build_matrix()
    if args.sample:
        matrix = matrix[:1]
        print(f"[sample] 试跑组合: {matrix[0]}", file=sys.stderr)
    if args.resume:
        done = load_completed(matrix)
        before = len(matrix)
        matrix = [(cc, t) for (cc, t) in matrix
                  if (cc, t, TARGET_YEARS[t][1]) not in done]
        print(f"[resume] 跳过 {before - len(matrix)} 个已完成组合，"
              f"剩余 {len(matrix)} 个", file=sys.stderr)

    t0 = time.time()
    log = []
    per_major = {kw: 0 for kw in keywords}
    per_target = {t: 0 for t in ALL_6}
    session = fresh_session()
    total = 0
    prog_path = assist.DATA_RAW / "batch_fetch_v4_progress.jsonl"
    for cc, target in matrix:
        session, n = run_combo(session, cc, target, keywords, log)
        total += n
        per_target[target] += n
        with prog_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"combo": f"{cc} -> {target}",
                                "year": TARGET_YEARS[target][1],
                                "n": n, "total": total,
                                "ts": time.strftime("%Y-%m-%d %H:%M:%S")},
                               ensure_ascii=False) + "\n")

    for e in log:
        kw = e.get("keyword")
        if kw in per_major and e.get("status") == "ok":
            per_major[kw] += 1

    elapsed = round(time.time() - t0, 1)
    summary = {
        "majors": keywords,
        "fetched": total,
        "per_major": per_major,
        "per_target": per_target,
        "elapsed_seconds": elapsed,
        "log": log,
    }
    out = assist.DATA_RAW / "batch_fetch_v4_log.json"
    out.write_text(json.dumps(summary, indent=2, ensure_ascii=False),
                   encoding="utf-8")
    print(f"[done] 共抓取 {total} 份报告，耗时 {elapsed}s，日志 -> {out.name}",
          file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
