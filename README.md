# PhotoCabin v4 — PNG 프레임 버전

이번 버전부터 프레임은 모두 PNG를 사용합니다.

## 프레임 파일명

frames/
- frame1.png
- frame2.png
- frame3.png
- frame4.png
- frame5.png
- frame6.png
- frame7.png
- frame8.png
- frame9.png
- frame10.png

## 중요: PNG 프레임 구조

사진이 들어갈 네 칸은 반드시 투명(alpha 0)이어야 합니다.

합성 순서:
1. 선택한 사진 4장
2. 투명 PNG 프레임을 그 위에 합성

따라서 로고, 문구, 테두리, 장식은 사진 위에 정상적으로 표시됩니다.

## 사진 위치

1200x1800 기준:
- 1번: x=43, y=160, width=532, height=628
- 2번: x=625, y=160, width=532, height=628
- 3번: x=43, y=825, width=532, height=628
- 4번: x=625, y=825, width=532, height=628

## frame1.png

기존에 보내주신 1200x1800 프레임 이미지를 사용했고,
회색 사진 영역 4개를 실제 투명 영역으로 변환해서 넣었습니다.

frame2.png~frame10.png는 교체용 임시 PNG입니다.

## GitHub에 올릴 때

기존 v3 파일을 v4 파일로 덮어쓰고 Commit changes 하세요.
특히:
- app.js
- index.html
- sw.js
- frames/frame1.png ~ frame10.png

기존 JPG 프레임 파일은 삭제해도 됩니다.

GitHub Pages 링크는 그대로 유지됩니다.
