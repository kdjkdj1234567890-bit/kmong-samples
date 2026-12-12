# CleanClass Validator

클린룸 실 치수·FFU 풍량·입자 측정값·차압에서 **환기 회수(ACH)·회복시간·ISO 14644-1 등급 판정·필요 풍량**을 계산하는 정적 웹앱. 서버·유료 API·외부 라이브러리 없이 브라우저에서만 동작하고, 입력값은 저장 버튼을 누를 때만 localStorage에 남는다

- 데모: https://kdjkdj1234567890-bit.github.io/kmong-samples/cleanclass-validator/
- 제작 문의: https://kmong.com/gig/893254

## 계산하는 것

| 항목 | 방식 |
|---|---|
| 바닥 면적·체적 | 가로 × 세로, × 천장 높이 |
| 총 급기량 | FFU·HEPA 대수 × 개당 풍량 |
| 환기 회수(ACH) | 총 급기량 ÷ 체적 |
| 회복시간 | 완전혼합 가정 `t = 60 × ln(C₀/C₁) ÷ ACH` (분) — 100:1, 10:1 |
| 입자 95% UCL | n≥10 `평균 + 1.645×SD/√n`, n 2~9 `평균 + t×SD/√n` (t분포 95%) |
| 등급 판정 | ISO 14644-1:2015 Table 1 한도와 UCL·개별 위치를 함께 비교 |
| 달성 등급 | 0.5µm·5µm가 동시에 만족하는 가장 엄격한 등급 (한도 없는 크기는 제외) |
| 필요 측정 위치 | `⌈√면적⌉`, 최소 2곳 |
| 차압 구배 | 청정실 − 인접 구역, 10Pa 미만 부적합·ISO 5 이하 15Pa 권고 |
| 필요 풍량·추가 FFU | 목표 ACH × 체적 − 현재 급기량, 개당 풍량으로 나눠 올림 |
| 민감도 | FFU 대수 0.7·1.0·1.3·1.6배에서 ACH·회복시간 |

판정은 적합·주의·부적합 3단계. 입자 UCL 초과나 개별 위치 초과, 차압 10Pa 미만, 참고 하한의 60% 미만 ACH는 **부적합**, 참고 하한 미달·회복시간 초과·측정 위치 부족·한도 여유 10% 미만·ISO 5 이하 차압 15Pa 미만은 **주의**로 표시한다

## 프리셋

무균 충전실(ISO 5 · 24㎡) · 반도체 포토(ISO 3 · 240㎡) · 2차전지 조립(ISO 7 · 216㎡) · 병원 수술실(ISO 7 · 42㎡) · 식품 충전실(ISO 8 · 120㎡)

프리셋 값은 흔한 규모의 참고치이고, 실제 값은 설비 도면·FFU 사양서·입자 측정 성적서로 바꿔 넣어야 한다. 2차전지 프리셋은 측정 위치가 6곳뿐이라 일부러 **주의**가 뜬다

## 실행

```bash
python3 -m http.server 8080
# http://127.0.0.1:8080/
```

## 테스트

```bash
python3 test/run_tests.py              # QuickJS로 engine.js + test/engine.test.js 실행 (127개)
python3 test/run_tests.py --playwright # 같은 테스트를 Chromium에서
python3 test/e2e.py                    # 화면·판정·복사·저장·CSV·인쇄·모바일 E2E (53개)
```

`test/e2e.py`는 Playwright(Chromium)가 필요하다. 브라우저를 띄울 수 없는 환경에서는 실행되지 않으니, 배포 주소를 실제 브라우저로 열어 확인한다

## 파일

```
index.html            화면·판정·입자 표·차압 구배·개선안·민감도·인쇄·CSV
engine.js             ISO 한도표·UCL·ACH·회복·등급·판정 (UMD, 브라우저/QuickJS 공용)
test/engine.test.js   단위 테스트 127개
test/run_tests.py     QuickJS/Playwright 테스트 러너
test/e2e.py           브라우저 E2E
screenshots/          PC·모바일·인쇄 화면과 PDF 1장
```

## 면책

계산 보조 도구이며 실제 등급 판정·밸리데이션을 보증하지 않는다. ACH 권장 하한은 업계 설계 관행 참고치이고 ISO·GMP 규격값이 아니다. 입자 한도는 ISO 14644-1:2015 Table 1을 옮겨 적은 것이며, 최종 판정은 공인 시험기관 성적서와 밸리데이션 계획서로 확인한다
