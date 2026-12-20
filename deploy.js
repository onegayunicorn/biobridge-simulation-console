/* GitHub deploy controller.
 *
 * Token login, commit + push of this app's files to the target repository, and
 * a GitHub Pages deploy. The token is kept in memory only, is never written to
 * storage, never logged, and never sent anywhere except the GitHub API.
 */
const API = 'https://api.github.com';
const REPO_OWNER = 'onegayunicorn';
const REPO_NAME = 'biobridge-simulation-console';
const BRANCH = 'main';

// Files that make up the deployable app. Kept explicit so the token never
// needs access to anything else in the workspace.
const APP_FILES = [
  'index.html',
  'styles.css',
  'main.js',
  'content.js',
  'lab.js',
  'protocol.js',
  'production.js',
  'interlocks.js',
  'submission.js',
  'kernel.js',
  'kernel_drivers.js',
  'repos.js',
  'repos_content.js',
  'telemetry_crypto.js',
  'scaffold.js',
  'simulation.js',
  'recovery.js',
  'production_content.js',
  'submission_content.js',
  'interlock_script.js',
  'esp32_node.js',
  'deploy.js',
  'verify.js',
  'verify_vectors.js',
  'verify_controller.js',
  'dna_lab.js',
  'dna_lab_controller.js',
  'dna_vectors.js',
  'pwa.js',
  'locales/en.json',
  'manifest.webmanifest',
  'sw.js',
  'icons/icon.svg',
  'icons/icon-maskable.svg',
  '.gitignore',
  'README.md',
];

const EXPECTED_SHA = {};

const byId = (id) => document.getElementById(id);

const text = (id, value) => {
  const node = byId(id);
  if (node) node.textContent = value;
};

function setStatus(nodeId, kind, message) {
  const node = byId(nodeId);
  if (!node) return;
  node.textContent = message;
  node.className = `deploy-status ${kind}`;
  node.hidden = false;
}

function setBusy(buttonId, busy, busyLabel) {
  const button = byId(buttonId);
  if (!button) return;
  button.disabled = busy;
  const span = button.querySelector('span');
  if (span) {
    if (!button.dataset.label) button.dataset.label = span.textContent;
    span.textContent = busy ? busyLabel : button.dataset.label;
  }
}

export class DeployController {
  constructor({ t, toast }) {
    this.t = t;
    this.toast = toast;
    this.token = '';
    this.account = null;
    this.repo = null;
    this.busy = false;
  }

  init() {
    this.bind();
    this.refresh();
  }

  bind() {
    byId('deployToken').addEventListener('input', (event) => {
      this.token = event.target.value.trim();
      this.account = null;
      this.refresh();
    });
    byId('deployLogin').addEventListener('click', () => this.login());
    byId('deployPush').addEventListener('click', () => this.push());
    byId('deployPages').addEventListener('click', () => this.deployPages());
    byId('deployClear').addEventListener('click', () => this.clearToken());
    byId('deployCopy').addEventListener('click', () => this.copySummary());
  }

  headers() {
    return {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${this.token}`,
      'Content-Type': 'application/json',
    };
  }

  async api(path, options = {}) {
    const response = await fetch(`${API}${path}`, {
      ...options,
      headers: { ...this.headers(), ...(options.headers || {}) },
    });
    if (!response.ok) {
      let detail = '';
      try {
        const body = await response.json();
        detail = body?.message || '';
      } catch {
        detail = '';
      }
      const error = new Error(detail || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  async login() {
    if (this.busy) return;
    if (!this.token) {
      this.toast(this.t('deploy.error.tokenRequired'), 'error');
      return;
    }
    this.busy = true;
    setBusy('deployLogin', true, this.t('deploy.busy.login'));
    setStatus('deployLoginStatus', 'busy', this.t('deploy.busy.login'));
    try {
      const user = await this.api('/user');
      const repo = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}`);
      this.account = user;
      this.repo = repo;
      setStatus('deployLoginStatus', 'ok', this.t('deploy.login.ok', { login: user.login, repo: repo.full_name }));
      this.toast(this.t('deploy.login.toast', { login: user.login }));
      this.refresh();
    } catch (error) {
      this.account = null;
      this.repo = null;
      const key = error.status === 401 ? 'deploy.error.unauthorized' : error.status === 404 ? 'deploy.error.repoNotFound' : 'deploy.error.login';
      setStatus('deployLoginStatus', 'fail', this.t(key));
      this.toast(this.t(key), 'error');
      this.refresh();
    } finally {
      this.busy = false;
      setBusy('deployLogin', false);
    }
  }

  async readFiles() {
    const files = [];
    for (const path of APP_FILES) {
      const response = await fetch(path, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Could not read ${path}`);
      const content = await response.text();
      files.push({ path, content });
    }
    return files;
  }

  async getBranchHead() {
    const ref = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/ref/heads/${BRANCH}`);
    return ref.object.sha;
  }

  async push() {
    if (this.busy) return;
    if (!this.account) {
      this.toast(this.t('deploy.error.loginFirst'), 'error');
      return;
    }
    this.busy = true;
    setBusy('deployPush', true, this.t('deploy.busy.push'));
    setStatus('deployPushStatus', 'busy', this.t('deploy.busy.push'));
    try {
      const files = await this.readFiles();
      const headSha = await this.getBranchHead();
      const headTree = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/commits/${headSha}`);
      const baseTree = headTree.tree.sha;
      const baseTreeBody = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/trees/${baseTree}?recursive=1`);
      const basePaths = new Set((baseTreeBody.tree || []).map((entry) => entry.path));

      // Build blobs for every app file.
      const blobs = [];
      for (const file of files) {
        const blob = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/blobs`, {
          method: 'POST',
          body: JSON.stringify({ content: file.content, encoding: 'utf-8' }),
        });
        blobs.push({ path: file.path, sha: blob.sha });
      }

      // Build a new tree that mirrors the base tree but replaces/adds app files.
      const entries = [];
      const appPaths = new Set(files.map((file) => file.path));
      for (const entry of baseTreeBody.tree || []) {
        if (appPaths.has(entry.path)) continue;
        entries.push({ path: entry.path, mode: entry.mode, type: entry.type, sha: entry.sha });
      }
      for (const blob of blobs) {
        entries.push({ path: blob.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const tree = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/trees`, {
        method: 'POST',
        body: JSON.stringify({ base_tree: baseTree, tree: entries }),
      });

      const commit = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/commits`, {
        method: 'POST',
        body: JSON.stringify({
          message: 'Deploy BioBridge Simulation Console',
          tree: tree.sha,
          parents: [headSha],
        }),
      });

      await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/git/refs/heads/${BRANCH}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: commit.sha }),
      });

      setStatus('deployPushStatus', 'ok', this.t('deploy.push.ok', { sha: commit.sha.slice(0, 7), count: files.length }));
      this.toast(this.t('deploy.push.toast', { sha: commit.sha.slice(0, 7) }));
      this.refresh();
    } catch (error) {
      const key = error.status === 403 ? 'deploy.error.forbidden' : error.status === 404 ? 'deploy.error.repoNotFound' : 'deploy.error.push';
      setStatus('deployPushStatus', 'fail', this.t(key));
      this.toast(this.t(key), 'error');
      this.refresh();
    } finally {
      this.busy = false;
      setBusy('deployPush', false);
    }
  }

  async deployPages() {
    if (this.busy) return;
    if (!this.account) {
      this.toast(this.t('deploy.error.loginFirst'), 'error');
      return;
    }
    this.busy = true;
    setBusy('deployPages', true, this.t('deploy.busy.pages'));
    setStatus('deployPagesStatus', 'busy', this.t('deploy.busy.pages'));
    try {
      let site = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/pages`).catch(() => null);
      if (!site) {
        site = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/pages`, {
          method: 'POST',
          body: JSON.stringify({
            source: { branch: BRANCH, path: '/' },
          }),
        });
      } else {
        site = await this.api(`/repos/${REPO_OWNER}/${REPO_NAME}/pages`, {
          method: 'PUT',
          body: JSON.stringify({
            source: { branch: BRANCH, path: '/' },
          }),
        });
      }
      const url = site?.html_url || `https://${REPO_OWNER}.github.io/${REPO_NAME}/`;
      setStatus('deployPagesStatus', 'ok', this.t('deploy.pages.ok', { url }));
      this.toast(this.t('deploy.pages.toast'));
      this.refresh();
    } catch (error) {
      const key = error.status === 403 ? 'deploy.error.pagesForbidden' : error.status === 404 ? 'deploy.error.pagesNotFound' : 'deploy.error.pages';
      setStatus('deployPagesStatus', 'fail', this.t(key));
      this.toast(this.t(key), 'error');
      this.refresh();
    } finally {
      this.busy = false;
      setBusy('deployPages', false);
    }
  }

  clearToken() {
    this.token = '';
    this.account = null;
    this.repo = null;
    byId('deployToken').value = '';
    ['deployLoginStatus', 'deployPushStatus', 'deployPagesStatus'].forEach((id) => {
      const node = byId(id);
      if (node) { node.hidden = true; node.textContent = ''; }
    });
    this.refresh();
  }

  copySummary() {
    const lines = [
      `Repository: ${REPO_OWNER}/${REPO_NAME}`,
      `Branch: ${BRANCH}`,
      `Account: ${this.account?.login || 'not logged in'}`,
      `Files: ${APP_FILES.length}`,
      `Pages: ${this.repo?.html_url || 'not deployed'}`,
    ];
    const text = lines.join('\n');
    navigator.clipboard?.writeText(text).then(
      () => this.toast(this.t('deploy.summary.copied')),
      () => this.toast(this.t('deploy.summary.copyError'), 'error')
    );
  }

  refresh() {
    const loggedIn = Boolean(this.account);
    const pagesUrl = this.repo?.html_url || '';
    byId('deployPush').disabled = !loggedIn;
    byId('deployPages').disabled = !loggedIn;
    byId('deployClear').disabled = !this.token;
    byId('deployCopy').disabled = !loggedIn;
    text('deployAccount', loggedIn ? this.account.login : this.t('deploy.notLoggedIn'));
    text('deployPagesUrl', pagesUrl || this.t('deploy.pages.notSet'));
    const hint = byId('deployHint');
    if (hint) hint.textContent = loggedIn
      ? this.t('deploy.hint.ready')
      : this.t('deploy.hint.login');
  }
}
