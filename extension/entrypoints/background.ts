import { seedProfile } from '../data/seed-profile';
import { answerFields } from '../services/ai';
import { isQuestionLike, isSensitiveQuestion } from '../services/answer-history';
import { applyResultsToReport } from '../services/application-history';
import { chatAboutApplication } from '../services/chat';
import { loadPolicy, siteAllowed } from '../services/policy';
import { autoFillBlockedOn } from '../services/site-rules';
import { applyEditsOnActiveTab, runOnActiveTab, runOnTab, showFillToastOnTab } from '../services/tab-bridge';
import {
  clearAnswers, clearApplications, deleteApplication, getResume, getSettings, hasProfile, listAnswers,
  listApplications, listResumes, loadProfile, rememberAnswer, rememberApplication, saveProfile,
} from '../storage/db';
import type { AiAnswersRequest, ChatRequest, FillReport } from '../types/form';
import type { Settings } from '../types/profile';

let latestReport: FillReport | null = null;
const autoFilling = new Set<number>();

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(async () => {
    if (!(await hasProfile())) await saveProfile(seedProfile());
  });

  browser.commands.onCommand.addListener((command) => {
    if (command === 'fill-again') void runShortcutFill();
  });

  browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
    if (!message || typeof message !== 'object' || !('type' in message)) return undefined;

    switch (message.type) {
      case 'JAA_GET_RESUME':
        void selectedResumeFile().then(sendResponse, () => sendResponse(null));
        return true;
      case 'JAA_AI_STATUS':
        void aiStatus().then(sendResponse, () => sendResponse({ enabled: false }));
        return true;
      case 'JAA_GET_ANSWERS':
        void listAnswers().then(sendResponse, () => sendResponse([]));
        return true;
      case 'JAA_REMEMBER_ANSWER': {
        const input = (message as { input?: Parameters<typeof rememberAnswer>[0] }).input;
        void Promise.resolve(input ? rememberAnswer(input) : undefined).then(
          () => sendResponse(true),
          () => sendResponse(false),
        );
        return true;
      }
      case 'JAA_CLEAR_ANSWERS':
        void clearAnswers().then(() => sendResponse(true), () => sendResponse(false));
        return true;
      case 'JAA_GET_APPLICATIONS':
        void listApplications().then(sendResponse, () => sendResponse([]));
        return true;
      case 'JAA_CLEAR_APPLICATIONS':
        void clearApplications().then(() => sendResponse(true), () => sendResponse(false));
        return true;
      case 'JAA_DELETE_APPLICATION': {
        const id = (message as { id?: string }).id;
        void Promise.resolve(id ? deleteApplication(id) : undefined).then(
          () => sendResponse(true),
          () => sendResponse(false),
        );
        return true;
      }
      case 'JAA_AUTO_FILL': {
        const tab = _sender.tab;
        if (!tab?.id) {
          sendResponse({ ok: false, reason: 'no-tab' });
          return false;
        }
        void autoFillTab(tab.id, tab.url ?? '').then(
          sendResponse,
          () => sendResponse({ ok: false, reason: 'error' }),
        );
        return true;
      }
      case 'JAA_AI_ANSWERS': {
        const request = message as unknown as AiAnswersRequest;
        void (async () => {
          const [settings, profile, answers, applications, resume] = await Promise.all([
            getSettings(), loadProfile(), listAnswers(), listApplications(), activeResume(),
          ]);
          // Always use the current local profile, never a profile supplied by the popup.
          return answerFields(
            profile, request.fields, settings, answers, applications, request.job,
            settings.aiParseCv ? resume?.text : undefined, request.pageText,
          );
        })().then(sendResponse, () => sendResponse({ answers: {}, error: 'AI request could not start.' }));
        return true;
      }
      case 'JAA_CHAT': {
        const request = message as unknown as ChatRequest;
        void answerChat(request)
          .then(sendResponse, () => sendResponse({ answer: 'The assistant could not start. Try again.', local: true }));
        return true;
      }
      case 'JAA_REPORT_SAVE': {
        const report = (message as { report?: FillReport }).report;
        if (!report?.fields) {
          sendResponse(false);
          return false;
        }
        latestReport = report;
        void (async () => {
          const resume = await activeResume();
          await rememberApplication({ report, resumeId: resume?.id ?? null });
        })().then(() => sendResponse(true), () => sendResponse(false));
        return true;
      }
      case 'JAA_REPORT_GET':
        sendResponse(latestReport);
        return false;
      default:
        return undefined;
    }
  });
});

/** Chat is read-only until the user explicitly asks for an edit; then apply it safely. */
async function answerChat(request: ChatRequest) {
  const [settings, profile, answers, applications, resume] = await Promise.all([
    getSettings(), loadProfile(), listAnswers(), listApplications(), activeResume(),
  ]);
  const report = request.report ?? latestReport ?? undefined;
  const reply = await chatAboutApplication({
    question: request.question ?? '',
    history: request.history ?? [],
    report,
    profile,
    settings,
    answers,
    applications,
    resumeText: settings.aiParseCv ? resume?.text : undefined,
  });

  if (!reply.edits?.length || !report) return reply;

  try {
    const applied = await applyEditsOnActiveTab(report, reply.edits);
    if (!applied.length) {
      return {
        ...reply,
        answer: `${reply.answer}\n\nI could not apply those changes on the page. Refresh the form and fill it again.`,
        applied: [],
      };
    }

    const appliedIds = new Set(applied.map((field) => field.id));
    const updated = applyResultsToReport(report, applied);
    latestReport = updated;
    const resume = await activeResume();
    await rememberApplication({ report: updated, resumeId: resume?.id ?? null });

    // Remember ordinary wording the user asked AI to change so later forms reuse it.
    await Promise.all(applied
      .filter((field) => field.status === 'filled' && isQuestionLike(field.label, field.kind) && !isSensitiveQuestion(field.label))
      .map((field) => rememberAnswer({
        label: field.label, answer: field.value, kind: field.kind, source: 'ai',
      })));

    return {
      ...reply,
      answer: `${reply.answer}\n\nApplied ${applied.length} change${applied.length === 1 ? '' : 's'} to this form. Review them on the page — I did not submit anything.`,
      applied: reply.edits.filter((edit) => appliedIds.has(edit.id)),
      updatedReport: updated,
    };
  } catch (error) {
    return {
      ...reply,
      error: error instanceof Error ? error.message : 'The suggestion could not be applied.',
    };
  }
}

/**
 * Auto-fill is triggered by the content script only after it recognizes a job
 * application page. It reuses the same frame fan-out as a manual fill, but
 * leaves existing values alone and skips the toast when no form was found.
 */
async function autoFillTab(
  tabId: number,
  expectedUrl: string,
): Promise<{ ok: boolean; filled?: number; reason?: string }> {
  const settings = await getSettings();
  if (!settings.autoFill) return { ok: false, reason: 'disabled' };

  const profile = await loadProfile();
  if (!profile.contact.fullName) return { ok: false, reason: 'profile' };
  if (autoFilling.has(tabId)) return { ok: false, reason: 'busy' };

  autoFilling.add(tabId);
  try {
    const tab = await browser.tabs.get(tabId);
    if (!tab.url || !/^https?:\/\//.test(tab.url)) return { ok: false, reason: 'unsupported' };
    if (expectedUrl && !samePage(tab.url, expectedUrl)) return { ok: false, reason: 'stale' };
    // The user's own site switch and enterprise policy both end the page watcher.
    if (autoFillBlockedOn(tab.url, settings) || !siteAllowed(tab.url, await loadPolicy())) {
      return { ok: false, reason: 'disabled' };
    }

    const resume = await activeResume();
    const report = await runOnTab(tabId, tab.url, profile, Boolean(resume), {
      onlyEmpty: true,
      showToast: false,
    });
    if (!report.fields.length) return { ok: false, reason: 'no-fields' };

    latestReport = report;
    // A duplicate trigger from another frame should not create another history
    // entry or toast when there was nothing new to fill.
    if (report.counts.filled === 0) return { ok: true, filled: 0 };

    await rememberApplication({ report, resumeId: resume?.id ?? null });
    await showFillToastOnTab(tabId, report);
    await flashBadge(String(report.counts.filled), '#16a34a');
    return { ok: true, filled: report.counts.filled };
  } catch {
    return { ok: false, reason: 'error' };
  } finally {
    autoFilling.delete(tabId);
  }
}

/** Ignore hash-only changes, but treat a different path or query as a new page. */
function samePage(a: string, b: string): boolean {
  try {
    const left = new URL(a);
    const right = new URL(b);
    return left.origin === right.origin && left.pathname === right.pathname && left.search === right.search;
  } catch {
    return false;
  }
}

async function runShortcutFill(): Promise<void> {
  try {
    const profile = await loadProfile();
    if (!profile.contact.fullName) {
      await flashBadge('!', '#dc2626');
      return;
    }
    const resume = await activeResume();
    const report = await runOnActiveTab(profile, Boolean(resume));
    latestReport = report;
    await rememberApplication({ report, resumeId: resume?.id ?? null });
    await flashBadge(String(report.counts.filled), '#16a34a');
  } catch {
    await flashBadge('!', '#dc2626');
  }
}

async function flashBadge(text: string, color: string): Promise<void> {
  try {
    await browser.action.setBadgeBackgroundColor({ color });
    await browser.action.setBadgeText({ text });
    setTimeout(() => { void browser.action.setBadgeText({ text: '' }); }, 2000);
  } catch {
    // Badge feedback is best-effort; filling still works without it.
  }
}

function aiEnabled(settings: Settings): boolean {
  return settings.aiEnabled && settings.aiProvider === 'openai-compatible' && Boolean(settings.aiApiKey);
}

async function aiStatus(): Promise<{ enabled: boolean }> {
  return { enabled: aiEnabled(await getSettings()) };
}

/** Prefer the explicitly selected CV, but fall back to the only stored CV. */
async function activeResume() {
  const settings = await getSettings();
  const selected = settings.selectedResumeId ? await getResume(settings.selectedResumeId) : undefined;
  return selected?.file ? selected : (await listResumes())[0] ?? null;
}

async function selectedResumeFile() {
  const resume = await activeResume();
  if (!resume?.file) return null;
  const bytes = new Uint8Array(await resume.file.arrayBuffer());
  return { name: resume.fileName, mimeType: resume.mimeType, bytes: Array.from(bytes) };
}


