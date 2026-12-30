// Pattern Studio in ArkWeb.
// The web app (copied from ../src into rawfile/www by sync-web.mjs) is served from a virtual https origin,
// like the Android wrapper does: ArkWeb blocks the cross-frame access and storage the app needs on
// resource:// and file:// URLs. NativeBridge.saveFile(dataUrl, filename) saves exports through the system picker.
import { webview } from '@kit.ArkWeb';
import { common } from '@kit.AbilityKit';
import { picker, fileIo as fs } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';

const HOST = 'app.patternstudio.local';
const ORIGIN = `https://${HOST}/`;
const MIME: Record<string, string> = {
  'html': 'text/html', 'js': 'text/javascript', 'css': 'text/css', 'json': 'application/json',
  'svg': 'image/svg+xml', 'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'wasm': 'application/wasm'
};
const TEXT_TYPES: string[] = ['html', 'js', 'css', 'json', 'svg'];

/** Maps an app URL to its file under rawfile/www, or '' when it is not an app file. */
function rawPathOf(url: string): string {
  if (!url.startsWith(ORIGIN)) {
    return '';
  }
  let path = decodeURIComponent(url.substring(ORIGIN.length).split('#')[0].split('?')[0]);
  if (path === '') {
    path = 'index.html';
  }
  if (path.split('/').indexOf('..') >= 0) {
    return '';
  }
  return 'www/' + path;
}

function extOf(path: string): string {
  const dot = path.lastIndexOf('.');
  return dot < 0 ? '' : path.substring(dot + 1).toLowerCase();
}

class NativeBridge {
  private context: common.UIAbilityContext;
  private controller: webview.WebviewController;

  constructor(context: common.UIAbilityContext, controller: webview.WebviewController) {
    this.context = context;
    this.controller = controller;
  }

  /** Called by src/shared/studio.js for every export. */
  saveFile(dataUrl: string, filename: string): void {
    this.save(dataUrl, filename).then((msg: string) => this.report(true, msg)).catch((e: Error) => this.report(false, e.message));
  }

  private async save(dataUrl: string, filename: string): Promise<string> {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) {
      throw new Error('Invalid data URL');
    }
    const head = dataUrl.substring(0, comma);
    const body = dataUrl.substring(comma + 1);
    const options = new picker.DocumentSaveOptions();
    options.newFileNames = [filename.replace(/[\\/:*?"<>|]/g, '_') || 'pattern.png'];
    const uris: string[] = await new picker.DocumentViewPicker(this.context).save(options);
    if (uris.length === 0) {
      return '';
    }
    const file = fs.openSync(uris[0], fs.OpenMode.READ_WRITE | fs.OpenMode.CREATE | fs.OpenMode.TRUNC);
    try {
      if (head.endsWith(';base64')) {
        const bytes: Uint8Array = new util.Base64Helper().decodeSync(body);
        fs.writeSync(file.fd, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      } else {
        fs.writeSync(file.fd, decodeURIComponent(body));
      }
    } finally {
      fs.closeSync(file);
    }
    return filename;
  }

  private report(ok: boolean, msg: string): void {
    if (msg === '' && ok) {
      return; // the user cancelled the picker
    }
    const text = ok ? `已保存 Saved: ${msg}` : `保存失败 Save failed: ${msg}`;
    this.controller.runJavaScript(`window.__onStudioSaveResult && window.__onStudioSaveResult(${ok}, ${JSON.stringify(text)})`);
  }
}

@Entry
@Component
struct Index {
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: NativeBridge = new NativeBridge(getContext(this) as common.UIAbilityContext, this.controller);

  build() {
    Column() {
      Web({ src: ORIGIN + 'index.html', controller: this.controller })
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .fileAccess(false)
        .zoomAccess(false)
        .backgroundColor('#121315')
        .javaScriptProxy({ object: this.bridge, name: 'NativeBridge', methodList: ['saveFile'], controller: this.controller })
        .onInterceptRequest((event) => {
          if (!event) {
            return null;
          }
          const path = rawPathOf(event.request.getRequestUrl());
          if (path === '') {
            return null;
          }
          const response = new WebResourceResponse();
          try {
            const bytes: Uint8Array = getContext(this).resourceManager.getRawFileContentSync(path);
            const ext = extOf(path);
            response.setResponseData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
            response.setResponseMimeType(MIME[ext] ?? 'application/octet-stream');
            if (TEXT_TYPES.indexOf(ext) >= 0) {
              response.setResponseEncoding('utf-8');
            }
            response.setResponseCode(200);
            response.setReasonMessage('OK');
          } catch (e) {
            response.setResponseData('');
            response.setResponseCode(404);
            response.setReasonMessage('Not Found');
          }
          return response;
        })
        // Stay inside the app: block navigation to any other site.
        .onLoadIntercept((event) => !event.data.getRequestUrl().startsWith(ORIGIN))
        .width('100%')
        .height('100%')
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#121315')
  }
}
