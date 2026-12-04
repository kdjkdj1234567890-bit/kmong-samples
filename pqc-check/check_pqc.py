#!/usr/bin/env python3
"""
check_pqc.py — 크롬 2027-03-15 ECDSA P-256 CA 신뢰 중단 대응 진단 스크립트

서버에 실제로 붙어서 TLS 1.3 핸드셰이크를 하고, 서버가 내려주는 인증서 체인을
openssl s_client 로 받아 각 인증서의 공개키 알고리즘/곡선을 읽는다.
브라우저에서는 읽을 수 없는 정보라 이 스크립트(또는 서버 API)로만 확인된다.

사용법:
    python3 check_pqc.py example.com
    python3 check_pqc.py example.com www.example.com --port 443 --json out.json
    python3 check_pqc.py --file domains.txt

종료 코드: 0 정상 진단(판정 무관) / 2 입력·연결 오류
필요: openssl 3.x (하이브리드 ML-KEM 판정은 openssl 3.5+), python cryptography
"""

import argparse
import ipaddress
import json
import re
import shutil
import socket
import ssl
import subprocess
import sys
from datetime import datetime, timezone

from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import ec, rsa, ed25519, ed448, dsa

DEADLINE = datetime(2027, 3, 15, tzinfo=timezone.utc)
ECDSA_P256_NAMES = {"prime256v1", "secp256r1", "P-256"}


def run(cmd, timeout=25):
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                           stdin=subprocess.DEVNULL)
        return p.returncode, p.stdout + p.stderr
    except FileNotFoundError:
        return 127, "openssl not found"
    except subprocess.TimeoutExpired:
        return 124, "timeout"


def openssl_chain(host, port):
    """서버가 보내는 체인(리프 + 중간)을 PEM 으로 받는다."""
    code, out = run([
        "openssl", "s_client", "-connect", f"{host}:{port}",
        "-servername", host, "-showcerts",
    ])
    pems = re.findall(r"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----", out, re.S)
    verified = "Verify return code: 0 (ok)" in out or "Verification: OK" in out
    verify_line = ""
    m = re.search(r"Verify return code: (\d+) \(([^)]*)\)", out)
    if m:
        verify_line = f"{m.group(1)} ({m.group(2)})"
    return pems, verified, verify_line, code


def openssl_version():
    code, out = run(["openssl", "version"])
    m = re.search(r"OpenSSL (\d+)\.(\d+)", out)
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)


def openssl_group_probe(host, port, group):
    code, out = run([
        "openssl", "s_client", "-connect", f"{host}:{port}", "-servername", host,
        "-tls1_3", "-groups", group, "-brief",
    ], timeout=30)
    if "CONNECTION ESTABLISHED" not in out:
        return False, None
    m = re.search(r"Negotiated TLS1\.3 group: (\S+)", out)
    m2 = re.search(r"Ciphersuite: (\S+)", out)
    return True, {"group": m.group(1) if m else None,
                  "cipher": m2.group(1) if m2 else None}


def key_info(pub):
    if isinstance(pub, ec.EllipticCurvePublicKey):
        curve = pub.curve.name  # prime256v1 / secp384r1 / secp521r1 ...
        return {
            "type": "ECDSA",
            "curve": curve,
            "bits": pub.key_size,
            "label": f"ECDSA {('P-256' if curve in ECDSA_P256_NAMES else 'P-384' if curve == 'secp384r1' else 'P-521' if curve == 'secp521r1' else curve)}",
            "p256": curve in ECDSA_P256_NAMES,
        }
    if isinstance(pub, rsa.RSAPublicKey):
        return {"type": "RSA", "curve": None, "bits": pub.key_size,
                "label": f"RSA {pub.key_size}", "p256": False}
    if isinstance(pub, ed25519.Ed25519PublicKey):
        return {"type": "Ed25519", "curve": None, "bits": 256, "label": "Ed25519", "p256": False}
    if isinstance(pub, ed448.Ed448PublicKey):
        return {"type": "Ed448", "curve": None, "bits": 456, "label": "Ed448", "p256": False}
    if isinstance(pub, dsa.DSAPublicKey):
        return {"type": "DSA", "curve": None, "bits": pub.key_size,
                "label": f"DSA {pub.key_size}", "p256": False}
    return {"type": type(pub).__name__, "curve": None, "bits": None, "label": type(pub).__name__, "p256": False}


def name_of(n):
    try:
        cn = n.get_attributes_for_oid(x509.oid.NameOID.COMMON_NAME)
    except Exception:
        cn = []
    try:
        org = n.get_attributes_for_oid(x509.oid.NameOID.ORGANIZATION_NAME)
    except Exception:
        org = []
    return {"cn": cn[0].value if cn else None,
            "o": org[0].value if org else None,
            "text": n.rfc4514_string()}


def parse_certs(pems):
    out = []
    for i, pem in enumerate(pems):
        try:
            c = x509.load_pem_x509_certificate(pem.encode())
        except Exception:
            continue
        ki = key_info(c.public_key())
        is_ca = False
        try:
            bc = c.extensions.get_extension_for_class(x509.BasicConstraints)
            is_ca = bool(bc.value.ca)
        except Exception:
            pass
        sig = c.signature_algorithm_oid._name
        out.append({
            "index": i,
            "role": "leaf" if i == 0 else "ca",
            "subject": name_of(c.subject),
            "issuer": name_of(c.issuer),
            "not_before": c.not_valid_before_utc.isoformat(),
            "not_after": c.not_valid_after_utc.isoformat(),
            "days_left": (c.not_valid_after_utc - datetime.now(timezone.utc)).days,
            "key": ki,
            "is_ca": is_ca,
            "signature_algorithm": sig,
            "sha256": c.fingerprint(__import__("cryptography").hazmat.primitives.hashes.SHA256()).hex().upper(),
        })
    return out


def check(host, port=443, timeout=15):
    host = host.strip().lower()
    host = re.sub(r"^https?://", "", host).split("/")[0]
    if host.count(":") == 1 and not host.startswith("["):
        h, p = host.rsplit(":", 1)
        if p.isdigit():
            host, port = h, int(p)
    result = {
        "target": host,
        "port": port,
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "deadline": DEADLINE.date().isoformat(),
        "days_to_deadline": (DEADLINE - datetime.now(timezone.utc)).days,
        "scanner": "check_pqc.py (openssl s_client 직접 핸드셰이크)",
        "errors": [],
        "chain": [],
        "tls": {},
        "verdict": {},
    }
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        result["ip"] = sorted({i[4][0] for i in infos})[:4]
    except Exception as e:
        result["errors"].append(f"DNS 조회 실패: {e}")
        result["verdict"] = {"status": "error", "label": "확인 불가"}
        return result

    # 1) 체인
    if not shutil.which("openssl"):
        result["errors"].append("openssl 실행 파일을 찾을 수 없습니다.")
        result["verdict"] = {"status": "error", "label": "확인 불가"}
        return result
    pems, verified, verify_line, code = openssl_chain(host, port)
    if not pems:
        result["errors"].append("TLS 연결 또는 인증서 수신 실패 (포트 차단·비 HTTPS·시간 초과 가능)")
        result["verdict"] = {"status": "error", "label": "확인 불가"}
        return result
    result["chain"] = parse_certs(pems)
    result["tls"]["verify_code"] = verify_line or ("0 (ok)" if verified else None)
    result["tls"]["trusted"] = verified
    leaf = result["chain"][0]

    # 2) 하이브리드 ML-KEM 협상 (TLS 1.3)
    mlkem_runtime = openssl_version() >= (3, 5)
    ok_base, base = openssl_group_probe(host, port, "X25519")
    if mlkem_runtime:
        ok_pq, pq = openssl_group_probe(host, port, "X25519MLKEM768")
        hybrid = bool(ok_pq and pq and pq.get("group") == "X25519MLKEM768")
    else:
        ok_pq, pq, hybrid = False, None, None
    result["tls"]["tls13"] = bool(ok_base or ok_pq)
    result["tls"]["mlkem_runtime"] = mlkem_runtime
    result["tls"]["hybrid_mlkem"] = hybrid
    result["tls"]["negotiated_group"] = (pq or {}).get("group") if hybrid else (base or {}).get("group")
    result["tls"]["cipher"] = (pq or base or {}).get("cipher") if (ok_base or ok_pq) else None

    # 3) 판정
    ca_certs = [c for c in result["chain"][1:]]
    p256_cas = [c for c in ca_certs if c["is_ca"] and c["key"]["p256"]]
    leaf_p256 = leaf["key"]["p256"]
    covered = any(c["is_ca"] for c in ca_certs)
    if not covered:
        # 서버가 루트를 안 보내는 경우가 흔하다. 체인에 CA가 하나도 없으면 판정 근거 부족.
        status, label = "unknown", "판정 보류 (체인에 CA 인증서 없음)"
    elif p256_cas:
        status, label = "blocked", "2027-03-15 크롬 차단 대상"
    else:
        status, label = "safe", "차단 대상 아님 (P-256 CA 없음)"

    result["verdict"] = {
        "status": status,
        "label": label,
        "chain_has_p256_ca": bool(p256_cas),
        "p256_ca_names": [c["subject"]["cn"] or c["subject"]["text"] for c in p256_cas],
        "leaf_p256": leaf_p256,
        "leaf_key": leaf["key"]["label"],
        "expires_in_days": leaf["days_left"],
        "chain_complete_in_response": covered,
        "hybrid_mlkem": result["tls"]["hybrid_mlkem"],
        "notes": [
            "판정은 서버가 실제로 내려준 체인 기준이다. 크롬이 대체 체인(alternate chain)으로 다른 루트에 붙는 경우 결과가 달라질 수 있다.",
            "차단 조건은 'CA 키가 ECDSA P-256'인 경우다. 말단(서버) 인증서가 P-256 인 것은 차단 사유가 아니지만 크롬은 P-256 밖으로 옮기라고 권고한다.",
            "하이브리드 ML-KEM(X25519MLKEM768)은 권고 사항이며, 미적용이 차단 사유는 아니다.",
        ],
    }
    return result


def print_human(r):
    v = r["verdict"]
    print(f"\n■ {r['target']}:{r['port']}  ({r['checked_at']}, D-{r['days_to_deadline']} to 2027-03-15)")
    print(f"  판정: {v['label']}")
    print(f"  IP: {', '.join(r.get('ip') or []) or '-'}   신뢰검증: {r['tls'].get('verify_code') or '-'}")
    print(f"  TLS1.3: {r['tls'].get('tls13')}  하이브리드 ML-KEM: {r['tls'].get('hybrid_mlkem')}  협상그룹: {r['tls'].get('negotiated_group')}")
    print("  체인:")
    for c in r["chain"]:
        role = "리프" if c["role"] == "leaf" else "CA  "
        print(f"   {c['index']}. [{role}] {c['subject']['cn'] or c['subject']['text'][:40]:32.32} "
              f"<- {c['issuer']['cn'] or '-' :26.26} {c['key']['label']:12.12} "
              f"만료 {c['not_after'][:10]} ({c['days_left']}일)")
    if v.get("p256_ca_names"):
        print(f"  → P-256 CA: {', '.join(v['p256_ca_names'])}")
    if r["errors"]:
        print("  오류:", "; ".join(r["errors"]))
    for n in v.get("notes", [])[:2]:
        print("  *", n)


def main():
    ap = argparse.ArgumentParser(description="크롬 2027-03-15 P-256 CA 차단 대응 TLS 진단")
    ap.add_argument("hosts", nargs="*", help="도메인 (여러 개 가능)")
    ap.add_argument("--file", help="도메인 목록 파일 (한 줄에 하나)")
    ap.add_argument("--port", type=int, default=443)
    ap.add_argument("--json", help="결과를 JSON 으로 저장할 경로")
    ap.add_argument("--quiet", action="store_true", help="요약만 출력")
    a = ap.parse_args()

    targets = list(a.hosts)
    if a.file:
        with open(a.file, encoding="utf-8") as f:
            targets += [l.strip() for l in f if l.strip() and not l.startswith("#")]
    if not targets:
        ap.error("도메인을 하나 이상 지정하세요. 예: python3 check_pqc.py example.com")

    results = []
    for t in targets:
        r = check(t, a.port)
        results.append(r)
        if not a.quiet:
            print_human(r)
        else:
            print(f"{t}: {r['verdict']['label']}")
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(results if len(results) > 1 else results[0], f, ensure_ascii=False, indent=2)
        print(f"\nJSON 저장: {a.json}")
    return 0 if all(r["verdict"]["status"] != "error" for r in results) else 2


if __name__ == "__main__":
    sys.exit(main())
