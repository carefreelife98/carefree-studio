#!/usr/bin/env node

// packages/gentity-cli/src/cli.ts

import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';
import { writeFileSync } from 'node:fs';
import { analyze } from '@carefree-studio/gentity-core';
import { NODE_LABELS } from '@carefree-studio/shared';
import type { NodeEvent, GentityReport } from '@carefree-studio/shared';
import {
  searchGooglePlay,
  searchAppStore,
  fetchGooglePlayReviews,
  fetchAppStoreReviews,
} from '@carefree-studio/scraper-adapters';

function printReport(report: GentityReport): void {
  console.log('\n' + chalk.cyan.bold('━━━ 경쟁작 ━━━'));
  for (const c of report.competitors) {
    const platform = c.platform === 'google_play' ? chalk.green('GP') : chalk.blue('AS');
    console.log(`  ${platform} ${chalk.white.bold(c.title)}  ⭐${c.score}  ${chalk.dim(c.installs)}`);
  }

  console.log('\n' + chalk.cyan.bold('━━━ 유저 인사이트 ━━━'));
  console.log(chalk.green('  👍 강점'));
  for (const s of report.insights.topStrengths.slice(0, 5)) {
    console.log(`    - [★${s.score}] ${s.text}`);
  }
  console.log(chalk.red('  👎 불만'));
  for (const p of report.insights.topPainPoints.slice(0, 5)) {
    console.log(`    - [★${p.score}] ${p.text}`);
  }
  console.log(chalk.yellow('  🎯 미충족 니즈'));
  for (const n of report.insights.unmetNeeds.slice(0, 5)) {
    console.log(`    - [★${n.score}] ${n.text}`);
  }

  console.log('\n' + chalk.cyan.bold('━━━ AI 게임 컨셉 ━━━'));
  console.log(`  ${chalk.bold('제목')}: ${chalk.white.bold(report.concept.title)}`);
  console.log(`  ${chalk.bold('코어 루프')}: ${report.concept.coreLoop}`);
  console.log(`  ${chalk.bold('메카닉')}: ${report.concept.mechanics.join(', ')}`);
  console.log(`  ${chalk.bold('타겟 유저')}: ${report.concept.targetUser}`);
  console.log(`  ${chalk.bold('차별화')}: ${report.concept.differentiation}`);
  console.log(`  ${chalk.bold('수익화')}: ${report.concept.monetization}`);

  console.log(
    chalk.dim(
      `\n  리뷰 ${report.meta.totalReviewsAnalyzed}건 분석 | LLM ${report.meta.llmCallCount}회 호출 | ${Math.round(report.meta.executionTimeMs / 1000)}초 소요`,
    ),
  );
}

function generateMarkdown(report: GentityReport): string {
  const lines: string[] = [];
  lines.push(`# Gentity 분석 리포트: "${report.query}"\n`);
  lines.push(`> 생성일: ${new Date().toISOString().slice(0, 10)}\n`);

  lines.push(`## 경쟁작 분석 (${report.competitors.length}개)\n`);
  lines.push('| 앱 | 플랫폼 | 평점 | 설치 수 |');
  lines.push('|---|---|---|---|');
  for (const c of report.competitors) {
    lines.push(
      `| ${c.title} | ${c.platform === 'google_play' ? 'Google Play' : 'App Store'} | ⭐${c.score} | ${c.installs} |`,
    );
  }

  lines.push(`\n## 유저 인사이트\n`);
  lines.push(`### 강점\n`);
  for (const s of report.insights.topStrengths.slice(0, 10)) {
    lines.push(`- [★${s.score}][👍${s.thumbsUp}] ${s.text}`);
  }
  lines.push(`\n### 불만\n`);
  for (const p of report.insights.topPainPoints.slice(0, 10)) {
    lines.push(`- [★${p.score}][👍${p.thumbsUp}] ${p.text}`);
  }
  lines.push(`\n### 미충족 니즈\n`);
  for (const n of report.insights.unmetNeeds.slice(0, 10)) {
    lines.push(`- [★${n.score}][👍${n.thumbsUp}] ${n.text}`);
  }

  lines.push(`\n## AI 게임 컨셉: ${report.concept.title}\n`);
  lines.push(`- **코어 루프**: ${report.concept.coreLoop}`);
  lines.push(`- **메카닉**: ${report.concept.mechanics.join(', ')}`);
  lines.push(`- **타겟 유저**: ${report.concept.targetUser}`);
  lines.push(`- **차별화**: ${report.concept.differentiation}`);
  lines.push(`- **수익화**: ${report.concept.monetization}`);
  lines.push(`- **CPI 테스트 플랜**: ${report.concept.cpiTestPlan}`);

  lines.push(`\n---\n`);
  lines.push(
    `*리뷰 ${report.meta.totalReviewsAnalyzed}건 분석 | LLM ${report.meta.llmCallCount}회 호출 | ${Math.round(report.meta.executionTimeMs / 1000)}초 소요*`,
  );

  return lines.join('\n');
}

const program = new Command();

program.name('carefree-studio').description('Carefree Studio CLI — AI-powered game concept generator').version('0.0.1');

program
  .command('gentity')
  .description('경쟁작 분석 & AI 게임 컨셉 생성')
  .argument('<keyword>', '분석할 게임 장르 또는 키워드')
  .option('--max-competitors <number>', '최대 경쟁작 수', '10')
  .option('--reviews-per-app <number>', '앱당 리뷰 수', '200')
  .action(async (keyword: string, opts: { maxCompetitors: string; reviewsPerApp: string }) => {
    const spinner = ora({ text: '분석 준비 중...', spinner: 'dots' }).start();

    const emitter = (event: NodeEvent) => {
      const nodeLabel = NODE_LABELS.gentity[event.nodeId] ?? event.nodeId;

      if (event.type === 'node:start') {
        spinner.text = `${nodeLabel} 시작...`;
      } else if (event.type === 'node:progress') {
        spinner.text = event.data.message;
      } else if (event.type === 'node:complete') {
        spinner.succeed(`${nodeLabel} 완료`);
        spinner.start('다음 단계 진행 중...');
      } else if (event.type === 'node:error') {
        spinner.fail(`${nodeLabel} 실패: ${event.data.message}`);
      }
    };

    try {
      const report = await analyze(
        {
          query: keyword,
          maxCompetitors: parseInt(opts.maxCompetitors, 10),
          reviewsPerApp: parseInt(opts.reviewsPerApp, 10),
        },
        { searchGooglePlay, searchAppStore, fetchGooglePlayReviews, fetchAppStoreReviews },
        emitter,
      );

      spinner.stop();
      printReport(report);

      const filename = `gentity-report-${new Date().toISOString().slice(0, 10)}.md`;
      writeFileSync(filename, generateMarkdown(report), 'utf-8');
      console.log(chalk.dim(`\n📄 리포트 저장: ./${filename}`));
    } catch (error) {
      spinner.fail('분석 실패');
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(chalk.red(message));
      process.exit(1);
    }
  });

program.parse();
