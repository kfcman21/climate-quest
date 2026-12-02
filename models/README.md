# Tripo 3D 모델 넣는 곳

[Tripo](https://www.tripo3d.ai)에서 아래 프롬프트로 3D 모델을 만들고 **GLB 형식**으로 내려받아 이 폴더에 아래 이름으로 저장하세요.
파일이 있으면 사이트의 "3D로 보는 기후 위기" 섹션이 자동으로 그 모델을 사용하고, 없으면 내장 로우폴리 모델이 보입니다.
크기와 위치는 사이트가 자동으로 맞춥니다.

| 파일 이름 | 쓰이는 장면 | Tripo 프롬프트 예시 |
|---|---|---|
| `polar-bear.glb` | 북극 | `cute low-poly polar bear standing on four legs, white fur, stylized game asset` |
| `penguin.glb` | 남극 | `cute low-poly emperor penguin standing upright, stylized game asset` |
| `iceberg.glb` | 남극 (떨어져 나간 빙산) | `low-poly tabular iceberg, flat top, white and light blue ice, stylized` |
| `glacier-mountain.glb` | 히말라야 | `low-poly rocky mountain range with a valley, bare gray stone, no snow, diorama` |

## 팁

- 히말라야 산은 **눈이 없는 바위산**으로 만들어 주세요. 사이트가 온도에 따라 설선 위에 눈을 덮어 빙하 후퇴를 표현합니다.
- 다운로드 형식은 GLB를 고르세요. 파일 하나에 텍스처가 함께 들어 있어요.
- 모델 한 개는 5MB 이하를 권장해요(로딩 속도). Tripo에서 낮은 face 수(Low poly) 옵션을 쓰면 좋아요.
- 무료 플랜으로 만든 모델의 라이선스·저작자 표시 조건은 Tripo 이용약관에서 확인하세요.
- 파일을 넣은 뒤 GitHub에 푸시하면 Vercel이 자동으로 다시 배포합니다.
