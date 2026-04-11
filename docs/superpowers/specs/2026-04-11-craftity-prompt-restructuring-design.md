# Craftity Prompt Restructuring Design

**Date:** 2026-04-11
**Status:** Approved
**Scope:** LLM 프롬프트의 컨텍스트 구조를 개선하여 계약 준수율과 서비스 위임 정확도를 높임

## Problem Statement

현재 generation 노드가 LLM에게 전달하는 dependencies는 계약, 서비스 제약, 이전 코드가 하나의 긴 텍스트로 섞여 있습니다. 이로 인해:

1. LLM이 자기 파일의 계약과 다른 파일의 계약을 구분하지 못함
2. services의 **실제 코드**가 전달되어 LLM이 service를 import하지 않고 로직을 직접 재구현
3. 프로젝트 전체 맥락(파이프라인 단계, 파일 역할)이 LLM에게 전달되지 않음
4. 결과: GameScene 1427줄, service 무시, 22개 TSC 에러

## Design

### 핵심 원칙

**LLM에게 다른 파일의 실제 코드(구현 디테일)를 보여주지 않는다.** 계약(.d.ts)만 보여주면 LLM은 import해서 호출하는 수밖에 없다.

예외: `types/index.ts`와 `config/constants.ts`는 실제 코드를 전달한다 — enum 값, 상수 값이 필요하므로.

### 프롬프트 섹션 구조

각 generation 노드가 LLM에게 전달하는 dependencies를 4개 섹션으로 구조화:

```
[YOUR CONTRACT]
이 파일이 구현해야 할 .d.ts 인터페이스.
이 시그니처를 정확히 구현해야 합니다.

[PROJECT CONTRACTS]
프로젝트 전체의 .d.ts 인터페이스 계약.
다른 파일에서 export하는 클래스/타입을 import할 때 참고하세요.
import 경로와 이름은 이 계약에 명시된 것만 사용하세요.

[FOUNDATION CODE]
types/index.ts와 config/constants.ts의 실제 코드.
enum 값, 상수 값, 타입 정의를 여기서 확인하세요.

[CONSTRAINTS]
서비스 위임 규칙 등 특수 제약 (있는 경우).
```

### 노드별 적용

#### generate-foundations

foundations는 프로젝트 첫 번째 코드 생성이므로 참고할 이전 코드가 없음:

```
[YOUR CONTRACT] — 현재 파일의 .d.ts
[PROJECT CONTRACTS] — 전체 계약
```

#### generate-services

services는 foundations 이후 생성:

```
[YOUR CONTRACT] — 현재 service의 .d.ts
[PROJECT CONTRACTS] — 전체 계약
[FOUNDATION CODE] — types/index.ts + config/constants.ts 실제 코드
[CONSTRAINTS] — "Phaser를 import하지 마세요"
```

#### generate-objects

objects는 services 이후 생성. services의 **실제 코드가 아닌 계약만** 전달:

```
[YOUR CONTRACT] — 현재 object의 .d.ts
[PROJECT CONTRACTS] — 전체 계약 (services 계약 포함)
[FOUNDATION CODE] — types/index.ts + config/constants.ts 실제 코드
[CONSTRAINTS] — "비즈니스 로직은 services에 위임하세요" (services가 있는 경우)
```

#### generate-scenes

scenes는 순차 생성. 같은 페이즈 내 이전 scene의 실제 코드는 전달:

```
[YOUR CONTRACT] — 현재 scene의 .d.ts  
[PROJECT CONTRACTS] — 전체 계약
[FOUNDATION CODE] — types/index.ts + config/constants.ts 실제 코드
[SAME-PHASE CODE] — 이전에 생성된 scene 실제 코드 (BootScene → MenuScene 순서 참고용)
[CONSTRAINTS] — "비즈니스 로직은 services에 위임하세요"
```

#### generate-entry

entry는 마지막 생성:

```
[YOUR CONTRACT] — main.ts는 계약 없음 (export 없으므로). 이 섹션 생략.
[PROJECT CONTRACTS] — 전체 계약 (모든 scene을 import하기 위해)
[FOUNDATION CODE] — types/index.ts + config/constants.ts 실제 코드
```

### 구현 변경 범위

#### `generateSingleFile` 유틸리티는 변경하지 않음

현재 시그니처: `generateSingleFile(model, filePath, description, dependencies, assetManifest, phase)`

`dependencies` 문자열을 조립하는 책임은 **각 노드**에 있습니다. 유틸리티 시그니처는 변경 없음.

#### 변경 대상: 각 generation 노드의 `process()` 메서드

각 노드에서 dependencies 문자열을 조립하는 로직을 수정합니다. contracts 배열에서 현재 파일의 계약을 추출하는 헬퍼 함수를 추가합니다.

#### 새 헬퍼 함수

```typescript
// src/utils/prompt-context.ts

function findContractForFile(contracts: GeneratedFile[], tsFilePath: string): string | null
// "src/objects/Player.ts" → contracts에서 "src/objects/Player.d.ts" 찾아서 content 반환

function buildDependencies(options: {
  currentFilePath: string
  contracts: GeneratedFile[]
  foundationFiles: GeneratedFile[]
  samePhaseFiles?: GeneratedFile[]   // scenes 순차 생성용
  serviceConstraint?: string
}): string
// 4개 섹션을 조립해서 하나의 dependencies 문자열 반환
```

### 기대 효과

| 지표 | Before | After |
|------|--------|-------|
| LLM이 service를 import하는 비율 | ~10% (무시) | ~90%+ (계약만 보이므로 import 강제) |
| GameScene 줄 수 | 1427줄 | ~200-400줄 |
| TSC 에러 수 | 22-70개 | 0-5개 |
| 계약 준수율 | 낮음 | 높음 (YOUR CONTRACT 섹션이 하이라이트) |

## Success Criteria

1. services가 있는 프로젝트에서 GameScene이 500줄 이하로 생성
2. objects/scenes에 services의 실제 코드가 전달되지 않음 (계약만)
3. LLM이 YOUR CONTRACT 섹션의 시그니처를 구현
4. 기존 테스트 전체 통과
