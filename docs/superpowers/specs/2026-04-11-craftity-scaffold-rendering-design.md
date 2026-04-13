# Craftity Scaffold Rendering Design

**Date:** 2026-04-11
**Status:** Approved
**Scope:** 계약(.d.ts)에서 클래스 골격(.scaffold.ts)을 결정론적으로 렌더링하여 LLM이 service를 반드시 사용하도록 코드 레벨에서 강제

## Problem Statement

프롬프트로 "service를 import해서 써라"고 아무리 강하게 지시해도, LLM은 service를 무시하고 GameScene에 전투 로직, 상태 관리 등을 직접 구현합니다. 이유: LLM에게 빈 파일을 주고 "전체를 생성하라"고 하면, 직접 구현이 service 호출보다 "자연스럽기" 때문입니다.

결과: GameScene 1254줄(truncation), UIScene 1451줄, services 존재하지만 미사용.

## Design: Scaffold + LLM Completion

### 핵심 아이디어

계약(.d.ts)에서 **클래스 골격 코드를 결정론적으로 렌더링**합니다. 골격에는 import문, class 선언, service 인스턴스화, 프로퍼티 선언, 빈 메서드 시그니처가 포함됩니다. LLM은 **메서드 바디만 채우고 필요한 private helper를 추가**합니다.

```
Before (현재):
  LLM에게: "GameScene.ts 전체를 생성하세요"
  → LLM이 1254줄 직접 구현 (service 무시)

After (scaffold):
  코드가 렌더링: GameScene 골격 (import + class + service 인스턴스 + 빈 메서드)
  LLM에게: "이 scaffold를 기반으로 메서드 바디를 구현하세요"
  → LLM이 this.battleService.fight() 호출 (service가 이미 인스턴스화됨)
```

### 적용 대상

| 파일 유형 | scaffold 적용 | 이유 |
|-----------|-------------|------|
| types/index.ts | X | 계약의 rawDeclarations가 이미 완성본 |
| config/constants.ts | X | 계약의 rawDeclarations가 이미 완성본 |
| services/*.ts | O | class 골격 + types import |
| objects/*.ts | O | class 골격 + extends + service import |
| scenes/*.ts | **O (핵심)** | class 골격 + service 인스턴스화 + lifecycle |
| main.ts | X | 매우 간단, 계약 없음 |

### Scaffold 렌더링 예시

계약:
```typescript
// src/scenes/GameScene.d.ts
import type { BattleService } from "../services/BattleService.js"
import type { PartyService } from "../services/PartyService.js"
import type { HeroPanel } from "../objects/HeroPanel.js"

export declare class GameScene extends Phaser.Scene {
  constructor()
  preload(): void
  create(): void
  update(time: number, delta: number): void
}
```

렌더링된 scaffold:
```typescript
import Phaser from 'phaser';
import { BattleService } from '../services/BattleService.js';
import { PartyService } from '../services/PartyService.js';
import type { HeroPanel } from '../objects/HeroPanel.js';

export class GameScene extends Phaser.Scene {
  // ─── Service instances (auto-generated from contracts) ───
  private readonly battleService: BattleService = new BattleService();
  private readonly partyService: PartyService = new PartyService();

  constructor() {
    super({ key: 'GameScene' });
  }

  preload(): void {
    // TODO: implement
  }

  create(): void {
    // TODO: implement — use this.battleService, this.partyService
  }

  update(time: number, delta: number): void {
    // TODO: implement
  }
}
```

### Service 인스턴스화 규칙

import 경로로 service vs object를 구분:

| import 경로 | scaffold 동작 |
|-------------|--------------|
| `../services/*.js` | `private readonly {name}: {Type} = new {Type}()` 프로퍼티 자동 생성 |
| `../objects/*.js` | `import type`으로 유지 (scene의 create()에서 동적 생성) |
| `../types/*.js` | `import type`으로 유지 |
| `../config/*.js` | `import { ... }` 값 import로 유지 |

### 프롬프트 통합

`buildDependencies`에 `[SCAFFOLD]` 섹션 추가:

```
[SCAFFOLD]
아래 코드를 기반으로 완성하세요.
import문과 class 선언은 절대 변경하지 마세요.
service 프로퍼티는 이미 인스턴스화되어 있으니 this.{serviceName}으로 사용하세요.
각 메서드의 TODO 주석을 실제 구현으로 교체하세요.
필요한 private 메서드를 추가할 수 있습니다.

```typescript
{scaffold code}
```​
```

### Scaffold 렌더링 함수

기존 `contracts/renderer.ts`에 `renderScaffold` 함수를 추가:

```typescript
function renderScaffold(contract: ContractFile, allContracts: ContractFile[]): string | null
```

- `kind: "declarations"` → `null` 반환 (scaffold 불필요)
- `kind: "class"` → import문 + class 선언 + service 인스턴스화 + 빈 메서드 바디

### LLM 출력 후처리

LLM이 scaffold를 기반으로 생성한 코드에서:
1. `stripMarkdownCodeBlock` + `stripNonCodePreamble` 기존 처리 유지
2. 추가 검증: scaffold의 import 라인이 생성 코드에 보존되었는지 확인. 누락된 import가 있으면 코드 앞에 자동 추가 (안전망)

### `buildDependencies` 변경

`BuildDependenciesOptions`에 `scaffold?: string` 필드 추가:

```typescript
interface BuildDependenciesOptions {
  currentFilePath: string
  contracts: GeneratedFile[]
  foundationFiles: GeneratedFile[]
  samePhaseFiles?: GeneratedFile[]
  hasServices?: boolean
  scaffold?: string              // ← 추가
}
```

scaffold가 있으면 `[SCAFFOLD]` 섹션을 `[YOUR CONTRACT]` 바로 뒤에 삽입.

### 각 generation 노드의 변경

#### generate-services

```typescript
for (const svc of design.services) {
  const scaffold = renderScaffold(
    findContractFile(contracts, `src/services/${svc.name}.ts`),
    contracts
  )
  const deps = buildDependencies({
    currentFilePath: `src/services/${svc.name}.ts`,
    contracts,
    foundationFiles,
    scaffold,
  })
  // generateSingleFile(...)
}
```

#### generate-objects

동일 패턴. object 계약에서 scaffold 렌더링, buildDependencies에 전달.

#### generate-scenes

동일 패턴. scene 계약에서 scaffold 렌더링 (service 인스턴스화 포함).

#### generate-foundations, generate-entry

변경 없음. scaffold 미적용.

## 기대 효과

| 지표 | Before | After |
|------|--------|-------|
| GameScene 줄 수 | 1254줄 (truncated) | ~200-400줄 |
| service 사용 여부 | 무시 (직접 구현) | 사용 (인스턴스 이미 존재) |
| UIScene 줄 수 | 1451줄 | ~200-400줄 (object import만, 로직 없음) |
| truncation 발생 | 빈번 | continuation + scaffold로 이중 방지 |

## Success Criteria

1. scenes에서 service 프로퍼티가 보존됨 (import + 인스턴스화)
2. GameScene이 500줄 이하
3. LLM이 scaffold의 import/class 선언을 변경하지 않음
4. 기존 테스트 전체 통과
5. 단순한 게임(services 없음)에서 scaffold 없이 기존 동작 유지
