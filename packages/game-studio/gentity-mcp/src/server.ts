// packages/gentity-mcp/src/server.ts

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { analyze } from '@carefree-studio/gentity-core';
import type { GentityReport } from '@carefree-studio/shared';
import {
  searchGooglePlay,
  searchAppStore,
  fetchGooglePlayReviews,
  fetchAppStoreReviews,
} from '@carefree-studio/scraper-adapters';

function formatReport(report: GentityReport): string {
  const lines: string[] = [];

  lines.push(`# Gentity 분석 결과: "${report.query}"\n`);

  lines.push(`## 경쟁작 (${report.competitors.length}개)\n`);
  for (const c of report.competitors) {
    lines.push(`- **${c.title}** (${c.platform === 'google_play' ? 'GP' : 'AS'}) ⭐${c.score} | ${c.installs}`);
  }

  lines.push(`\n## 유저 인사이트\n`);
  lines.push(`### 강점`);
  for (const s of report.insights.topStrengths.slice(0, 10)) {
    lines.push(`- [★${s.score}][👍${s.thumbsUp}] ${s.text}`);
  }
  lines.push(`### 불만`);
  for (const p of report.insights.topPainPoints.slice(0, 10)) {
    lines.push(`- [★${p.score}][👍${p.thumbsUp}] ${p.text}`);
  }
  lines.push(`### 미충족 니즈`);
  for (const n of report.insights.unmetNeeds.slice(0, 10)) {
    lines.push(`- [★${n.score}][👍${n.thumbsUp}] ${n.text}`);
  }

  lines.push(`\n## AI 게임 컨셉\n`);
  lines.push(`- **제목**: ${report.concept.title}`);
  lines.push(`- **코어 루프**: ${report.concept.coreLoop}`);
  lines.push(`- **메카닉**: ${report.concept.mechanics.join(', ')}`);
  lines.push(`- **타겟 유저**: ${report.concept.targetUser}`);
  lines.push(`- **차별화**: ${report.concept.differentiation}`);
  lines.push(`- **수익화**: ${report.concept.monetization}`);
  lines.push(`- **CPI 테스트**: ${report.concept.cpiTestPlan}`);

  lines.push(`\n---`);
  lines.push(
    `리뷰 ${report.meta.totalReviewsAnalyzed}건 분석 | LLM ${report.meta.llmCallCount}회 호출 | ${Math.round(report.meta.executionTimeMs / 1000)}초 소요`,
  );

  return lines.join('\n');
}

const server = new McpServer({
  name: 'gentity',
  version: '0.0.1',
});

server.tool(
  'gentity_analyze',
  '하이퍼캐주얼 게임 장르/키워드를 분석하여 경쟁작 리뷰 인사이트와 게임 컨셉을 생성합니다',
  {
    query: z.string().describe('분석할 게임 장르 또는 키워드 (예: "idle restaurant", "snake game")'),
    maxCompetitors: z.number().optional().default(10).describe('분석할 최대 경쟁작 수'),
    reviewsPerApp: z.number().optional().default(200).describe('앱당 수집할 리뷰 수'),
  },
  async ({ query, maxCompetitors, reviewsPerApp }) => {
    const report = await analyze(
      { query, maxCompetitors, reviewsPerApp },
      { searchGooglePlay, searchAppStore, fetchGooglePlayReviews, fetchAppStoreReviews },
    );

    return { content: [{ type: 'text' as const, text: formatReport(report) }] };
  },
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
