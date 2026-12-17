import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  By,
  EditorView,
  InputBox,
  Key,
  VSBrowser,
  WebDriver,
  WebElement,
  WebView,
  Workbench,
  until
} from 'vscode-extension-tester';

const FIXTURE = fs.readFileSync(path.join(__dirname, '..', 'e2e', 'fixtures', 'sample.yaml'), 'utf8');

describe('YAML Preview UI', function () {
  let browser: VSBrowser;
  let driver: WebDriver;
  let workDir: string;
  let webview: WebView | undefined;
  let fileCount = 0;

  before(function () {
    browser = VSBrowser.instance;
    driver = browser.driver;
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yaml-preview-e2e-'));
  });

  afterEach(async function () {
    await leaveWebview();
    await new Workbench().executeCommand('View: Close All Editor Groups');
  });

  after(function () {
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  function freshCopy(): string {
    const file = path.join(workDir, `sample-${++fileCount}.yaml`);
    fs.writeFileSync(file, FIXTURE);
    return file;
  }

  async function leaveWebview() {
    if (webview) {
      await webview.switchBack();
      webview = undefined;
    }
  }

  async function openPreview(file: string) {
    await browser.openResources(file);
    await new Workbench().executeCommand('Show YAML Preview');
    await driver.wait(
      async () => (await new EditorView().getOpenEditorTitles()).includes('YAML Preview'),
      20000,
      'YAML Preview did not open'
    );
    await focusPreview();
    await driver.wait(until.elementLocated(By.css('.yaml-table')), 20000, 'Preview table did not render');
  }

  // The preview opens beside the YAML file, so it lives in the last editor group.
  async function focusPreview() {
    const groups = await new EditorView().getEditorGroups();
    for (let i = groups.length - 1; i >= 0; i--) {
      if ((await groups[i].getOpenEditorTitles()).includes('YAML Preview')) {
        await groups[i].openEditor('YAML Preview');
        break;
      }
    }
    webview = new WebView();
    await webview.switchToFrame(20000);
  }

  async function valueCell(text: string): Promise<WebElement> {
    return driver.wait(
      until.elementLocated(By.xpath(`//span[normalize-space(text())='${text}']`)),
      10000,
      `Value "${text}" not found in preview`
    );
  }

  async function startEditing(text: string): Promise<WebElement> {
    await driver.actions().doubleClick(await valueCell(text)).perform();
    return driver.wait(until.elementLocated(By.css('input:not(.key-cell-input)')), 5000, 'Edit field did not open');
  }

  async function waitForFile(file: string, predicate: (content: string) => boolean, message: string) {
    await driver.wait(async () => fs.existsSync(file) && predicate(fs.readFileSync(file, 'utf8')), 15000, message);
  }

  // Give a write that should not happen time to show up before asserting it didn't.
  async function assertUnchanged(file: string) {
    await driver.sleep(3000);
    assert.strictEqual(fs.readFileSync(file, 'utf8'), FIXTURE);
  }

  async function exportAs(item: string, target: string) {
    await (await driver.findElement(By.css('.export-button'))).click();
    await (await driver.wait(
      until.elementLocated(By.xpath(`//div[contains(@class,'export-menu-item') and contains(normalize-space(.),'${item}')]`)),
      5000
    )).click();
    await leaveWebview();
    const input = await InputBox.create(20000);
    await input.setText(target);
    await input.confirm();
  }

  it('saves an edited value and keeps comments, quotes and anchors', async function () {
    const file = freshCopy();
    await openPreview(file);

    const input = await startEditing('my-app');
    await input.sendKeys('renamed-app', Key.ENTER);

    await waitForFile(file, c => c.includes('renamed-app'), 'Edit was not written to the file');
    assert.strictEqual(
      fs.readFileSync(file, 'utf8'),
      FIXTURE.replace('name: my-app   # inline comment', 'name: renamed-app   # inline comment')
    );
  });

  it('does not write anything when an edit is cancelled with Escape', async function () {
    const file = freshCopy();
    await openPreview(file);

    const input = await startEditing('my-app');
    await input.sendKeys('discarded', Key.ESCAPE);

    await assertUnchanged(file);
    await valueCell('my-app');
  });

  it('does not write anything when a cell is left without changes', async function () {
    const file = freshCopy();
    await openPreview(file);

    await startEditing('my-app');
    await (await driver.findElement(By.css('.editing-guide'))).click();

    await assertUnchanged(file);
  });

  it('exports JSON through the save dialog', async function () {
    const file = freshCopy();
    const target = path.join(workDir, 'export.json');
    await openPreview(file);

    await exportAs('Save as JSON', target);

    await waitForFile(target, c => c.length > 0, 'JSON export was not written');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(target, 'utf8')), {
      name: 'my-app',
      version: '1.0',
      servers: [{ host: 'a.example.com', port: 80 }],
      defaults: { timeout: 30 }
    });
  });

  it('exports a PNG rendered inside the preview', async function () {
    const file = freshCopy();
    const target = path.join(workDir, 'export.png');
    await openPreview(file);

    await exportAs('Save as PNG', target);

    await driver.wait(async () => fs.existsSync(target) && fs.statSync(target).size > 1000, 15000, 'PNG export was not written');
    const signature = fs.readFileSync(target).subarray(0, 8);
    assert.deepStrictEqual([...signature], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it('follows VS Code theme changes', async function () {
    const file = freshCopy();
    await openPreview(file);

    const theme = async () => (await driver.findElement(By.css('[data-theme]'))).getAttribute('data-theme');
    assert.strictEqual(await theme(), 'dark');

    await leaveWebview();
    await new Workbench().executeCommand('Preferences: Color Theme');
    const picker = await InputBox.create();
    await picker.setText('Light Modern');
    await picker.confirm();

    try {
      await focusPreview();
      await driver.wait(async () => (await theme()) === 'light', 10000, 'Preview did not switch to the light theme');
    } finally {
      await leaveWebview();
      await new Workbench().executeCommand('Preferences: Color Theme');
      const restore = await InputBox.create();
      await restore.setText('Dark Modern');
      await restore.confirm();
    }
  });
});
