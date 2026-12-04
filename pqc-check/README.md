# TLS PQC 진단기 (chrome-2027)

크롬이 2027-03-15 부터 **ECDSA P-256 CA 키**로 이어지는 인증서 체인을 신뢰하지 않기로 한 것(Chrome Security Blog, 2026-12-03)에 맞춰,
도메인의 현재 체인을 읽고 교체 필요 여부를 판정하는 웹 진단기 + CLI.

공개 주소: https://kdjkdj1234567890-bit.github.io/kmong-samples/pqc-check/

## 판정 규칙

| 조건 | 판정 |
| --- | --- |
| 체인 상위(CA) 인증서 중 공개키가 ECDSA P-256 | `blocked` — 2027-03-15 크롬 차단 대상 |
| CA 는 모두 P-384 / RSA | `safe` — 차단 대상 아님 |
| 서버가 중간 CA 를 안 보내 체인을 못 만듦 | `unknown` — 판정 보류 |
| 리프(서버) 키가 P-256 | 차단 사유는 아니고 크롬 권고 대상(`leaf_p256`) |
| 하이브리드 ML-KEM `X25519MLKEM768` 미지원 | 차단 사유 아님, 권고 사항 |

- 판정은 **서버가 실제로 내려준 체인** 기준이다. 크롬이 대체 체인(alternate chain)으로 다른 루트에 붙으면 결과가 달라질 수 있다.
- 루트 인증서는 보통 전송되지 않는다. 전송된 중간 CA 까지만 본다.

## 데이터 경로

1. **같은 오리진의 `/api/check`** (자체 호스팅 시) — `api/check.js`. Node `tls` 로 직접 핸드셰이크.
2. **dnsrobot.net `/api/v2/ssl`** — 무키·CORS 허용. 체인 각 인증서의 키 알고리즘/비트와 지원 그룹을 반환. 분당 10회 제한.
3. **api.ssltest.com `/v1/check`** — 비동기(202 폴링), 곡선명까지 반환. 일부 호스트는 스캔이 끝나지 않아 45초에서 포기.

판정 계산은 세 경로 모두 `app.js` 안에서 직접 한다(스캐너의 등급을 그대로 믿지 않는다).

## 셀프 호스팅 (Vercel)

```bash
npx vercel            # 이 폴더를 프로젝트로 배포. /api/check 가 자동으로 함수가 된다.
```

배포되면 `app.js` 가 자체 API 를 먼저 호출하고, 없을 때만 공개 스캐너로 넘어간다. 외부 의존을 없애려면 이 경로를 쓰면 된다.

로컬 실행:

```bash
node api/check.js 8899     # http://localhost:8899/ — 정적 파일 + /api/check
```

## CLI

```bash
python3 check_pqc.py example.co.kr --json result.json
python3 check_pqc.py --file domains.txt --quiet
```

- OpenSSL `s_client` 로 체인을 받아 `cryptography` 로 SPKI 를 판독한다.
- OpenSSL 3.5+ 면 `-groups X25519MLKEM768` 로 하이브리드 협상까지 확인한다(그 미만이면 `hybrid_mlkem: null` = 확인 불가).
- 출력 JSON 스키마는 `/api/check` 와 같다.

## 테스트

```bash
node tests/judge.test.js      # 실제 스캐너 응답 픽스처로 판정 로직 검증 (15 케이스)
```

`.scratch/` 는 테스트 픽스처 원본이라 배포 대상이 아니다.
