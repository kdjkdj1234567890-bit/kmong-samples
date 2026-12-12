# AMR Fleet Planner

창고 주문량·이동 거리·피킹 스테이션 조건에서 **필요 AMR 대수·처리능력·충전기 수·투자 회수 기간**을 계산하는 정적 웹앱. 서버·유료 API·외부 라이브러리 없이 브라우저에서만 동작하고, 입력값은 저장 버튼을 누를 때만 localStorage에 남는다

- 데모: https://kdjkdj1234567890-bit.github.io/kmong-samples/amr-fleet-planner/
- 제작 문의: https://kmong.com/gig/893254

## 계산하는 것

| 항목 | 방식 |
|---|---|
| 임무 1건 주기 | 왕복 이동 시간(가감속 운동학) + 도킹·상하차 시간, 교통 혼잡 계수 곱 |
| 이동 시간 | `v²/2a` 가속거리보다 길면 사다리꼴(가속·등속·감속), 짧으면 삼각(2√(d/a)) |
| 피크 수요 | 하루 라인 × 피크 계수 ÷ 피크 집중 시간 |
| 필요 대수 | `⌈피크 토트/h ÷ (대당 임무/h × 목표 가동률)⌉`와 하루 물량 기준 중 큰 값 |
| 충전기 | `⌈대수 × 충전시간 ÷ (배터리 가동 + 충전시간)⌉` |
| 스테이션 용량 | `스테이션 수 × 3600 ÷ 1토트 처리시간` — 로봇 능력과 따로 비교 |
| 투자비 | 대수 × 대당 가격 + 충전기 + 설치·공사 |
| 회수 기간 | 투자비 ÷ 월 인건비 절감(감축 인원 × 시급 × 1일 근무 × 월 근무일) |
| 민감도 | 편도 거리 0.7·1.0·1.3·1.6배에서 대수·투자비·회수 기간 |

판정은 적합·주의·부족 3단계. 스테이션 용량이 피크 수요보다 작으면 로봇을 늘려도 막히므로 **부족**으로 처리하고, 가동률 88% 초과·피크 여유 5% 미만·혼잡 계수 1.3 초과·회수 36개월 초과는 **주의**로 표시한다

## 프리셋

소형 3PL(하루 6,000라인) · 이커머스 피크형(9,000라인) · 제조 부품 창고(4,000라인) · 콜드체인(2,000라인)

프리셋 값은 흔한 규모의 참고치이고, 실제 값은 주문 데이터·창고 도면·AMR 업체 사양서로 바꿔 넣어야 한다

## 실행

```bash
python3 -m http.server 8080
# http://127.0.0.1:8080/
```

## 테스트

```bash
python3 test/run_tests.py              # QuickJS로 engine.js + test/engine.test.js 실행 (66개)
python3 test/run_tests.py --playwright # 같은 테스트를 Chromium에서
python3 test/e2e.py                    # 화면·판정·복사·저장·CSV·인쇄·모바일 E2E
```

`test/e2e.py`는 Playwright(Chromium)가 필요하다. 브라우저를 띄울 수 없는 환경에서는 실행되지 않으니, 배포 주소를 실제 브라우저로 열어 확인한다

리눅스 샌드박스에서 `chrome-headless-shell: error while loading shared libraries: libnspr4.so`로 죽으면, 저장소에 들어 있는 라이브러리 경로를 물려서 실행한다

```bash
LD_LIBRARY_PATH=/workspace/.local/lib/x86_64-linux-gnu:$LD_LIBRARY_PATH python3 test/e2e.py
```

## 파일

```
index.html          화면·판정·막대·민감도 표·인쇄·CSV
engine.js           파싱·운동학·대수·충전기·회수 계산과 판정 (UMD, 브라우저/QuickJS 공용)
test/engine.test.js 단위 테스트 66개
test/run_tests.py   QuickJS/Playwright 테스트 러너
test/e2e.py         브라우저 E2E
```

## 면책

계산 보조 도구이며 실제 대수·견적을 보증하지 않는다. 스테이션은 평균 처리시간만 반영했고 주문 편중·반품·재고 실사·충전 대기는 별도 여유가 필요하다. 최종 값은 AMR 업체 사양서와 창고 도면, 피킹 실측으로 확인한다
