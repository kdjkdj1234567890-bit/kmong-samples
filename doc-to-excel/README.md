# 문서표 추출 스튜디오 (DOC → XLSX)

PDF·거래명세서·발주서를 브라우저에서 바로 표로 뽑아 엑셀(.xlsx)·CSV·JSON으로 내려받는 데모입니다.
서버도 유료 API도 쓰지 않습니다. 파일은 업로드되지 않고 브라우저 메모리에서만 처리됩니다.

- 데모: https://kdjkdj1234567890-bit.github.io/kmong-samples/doc-to-excel/
- 샘플: 세금계산서 1p / 쇼핑몰 발주서 2p / 실험 결과·참고문헌 2p (`samples/`)
- 구성: PDF.js(Apache-2.0) 텍스트 좌표 추출 → 자체 표 복원 파서(`assets/extract.js`) → 자체 XLSX 생성기(`assets/xlsx.js`)

샘플 문서와 회사·금액·문헌은 전부 예시 데이터입니다.
