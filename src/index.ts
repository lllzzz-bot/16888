// @ts-nocheck
/**
 * 飞书多维表格「字段捷径」服务端代码（FaaS）
 *
 * 作用：读取一行里的 标题 / 正文 / 图片 / 标签，调用本项目的本地服务
 * （xhs-qr-publish）写入记录并生成二维码，再把二维码 PNG 作为附件、
 * 扫码地址作为文本返回给多维表格。
 *
 * 运行环境是飞书云端 Node 14 沙箱，所以：
 *   - 不使用 fetch / axios / node-fetch，只用内置 http/https；
 *   - 不使用 crypto / sharp（沙箱禁止）；
 *   - SERVICE_URL 必须是公网可访问地址（字段捷径在云端执行，访问不到你的局域网）。
 */
import http from 'http';
import https from 'https';
import { URL } from 'url';
import {
  basekit,
  FieldComponent,
  FieldCode,
  FieldType,
} from '@lark-opdev/block-basekit-server-api';

const DEFAULT_SERVICE_URL = 'http://127.0.0.1:8788';

function postJson(base, pathname, payload) {
  return new Promise((resolve, reject) => {
    const target = new URL(pathname, base);
    const body = JSON.stringify(payload || {});
    const mod = target.protocol === 'https:' ? https : http;
    const req = mod.request(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: target.pathname + target.search,
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
        },
        timeout: 15000,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (e) {
            return reject(new Error('服务返回的不是 JSON：' + text.slice(0, 200)));
          }
          if (res.statusCode >= 400) {
            return reject(new Error((json && json.error) || 'HTTP ' + res.statusCode));
          }
          resolve(json);
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('请求本地服务超时')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

/** 表单值可能是字符串、{value} 或数组，这里统一成文本 */
function asText(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join('\n');
  if (typeof v === 'object') return asText(v.value || v.text || v.name || '');
  return String(v);
}

/** 附件字段：飞书传给 execute 的是 [{name, url/content, ...}] */
function asMedia(v) {
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return list
    .map((item) => {
      if (typeof item === 'string') return { type: 'image', url: item, name: '' };
      const url = item.url || item.content || item.tmp_url || '';
      const name = item.name || '';
      const type = /\.(mp4|mov|webm|m3u8)(\?|$)/i.test(name || url) ? 'video' : 'image';
      return { type, url, name };
    })
    .filter((m) => m.url);
}

basekit.addField({
  i18n: {
    zh_cn: {
      title: '流量蜂红薯扫码发布捷径',
      description: '填写标题、正文和图片，生成小红书扫码发布二维码',
    },
  },
  formItems: [
    {
      key: 'serviceUrl',
      label: '插件服务地址',
      component: FieldComponent.Input,
      props: { placeholder: DEFAULT_SERVICE_URL },
      tooltips: [
        {
          type: 'text',
          content: '本插件服务（xhs-qr-publish）的公网地址，需外网可访问；本地 127.0.0.1 只适合调试。',
        },
      ],
      validator: { required: true },
    },
    {
      key: 'title',
      label: '标题',
      component: FieldComponent.FieldSelect,
      props: { supportTypes: [FieldType.Text] },
      validator: { required: true },
    },
    {
      key: 'body',
      label: '正文',
      component: FieldComponent.FieldSelect,
      props: { supportTypes: [FieldType.Text] },
    },
    {
      key: 'media',
      label: '图片/视频',
      component: FieldComponent.FieldSelect,
      props: { supportTypes: [FieldType.Attachment] },
      validator: { required: true },
    },
    {
      key: 'tags',
      label: '标签',
      component: FieldComponent.FieldSelect,
      props: { supportTypes: [FieldType.Text] },
    },
  ],
  resultType: {
    type: FieldType.Object,
    extra: {
      icon: 'https://www.feishu.cn/favicon.ico',
    },
    properties: [
      {
        key: 'qrImage',
        title: '发布二维码',
        type: FieldType.Attachment,
        isGroupByKey: true,
      },
      {
        key: 'link',
        title: '扫码发布链接',
        type: FieldType.Text,
        primary: true,
      },
      {
        key: 'code',
        title: '发布码',
        type: FieldType.Text,
      },
    ],
  },
  execute: async (formItemParams) => {
    const serviceUrl = (asText(formItemParams.serviceUrl) || DEFAULT_SERVICE_URL).replace(/\/+$/, '');
    const title = asText(formItemParams.title).trim();
    const body = asText(formItemParams.body);
    const tags = asText(formItemParams.tags);
    const media = asMedia(formItemParams.media);

    if (!title) {
      return { code: FieldCode.Error, msg: '标题不能为空', data: [] };
    }
    if (!media.length) {
      return { code: FieldCode.Error, msg: '请至少上传一张图片或一个视频', data: [] };
    }

    try {
      const created = await postJson(serviceUrl, '/api/rows', { title, body, media, tags });
      const rowId = created && created.row && created.row.id;
      if (!rowId) throw new Error('创建记录失败：服务未返回 row.id');

      const run = await postJson(serviceUrl, '/api/shortcut/run', { rowId });
      const item = run && run.items && run.items[0];
      if (!item || !item.code) throw new Error('生成二维码失败：服务未返回 code');

      const link = item.url;
      const qrImage = item.qrImageUrl || serviceUrl + '/qr/' + item.code + '.png';

      return {
        code: FieldCode.Success,
        data: {
          link,
          code: item.code,
          qrImage: [
            {
              name: 'xhs-publish-' + item.code + '.png',
              content: qrImage,
              contentType: 'attachment/url',
            },
          ],
        },
      };
    } catch (err) {
      return { code: FieldCode.Error, msg: '生成失败：' + (err && err.message), data: [] };
    }
  },
});

export default basekit;
