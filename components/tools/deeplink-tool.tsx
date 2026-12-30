'use client';

import { ChoiceGroup } from '@/components/choice-group';
import { play, visible } from '@/components/motion';
import { useLayoutEffect, useRef, useMemo, useState } from 'react';
import { QrCode } from 'lucide-react';
import type { ToolProps } from '@/lib/paste-routing';
import { ToolCard } from '@/components/tool-card';
import { CopyButton } from '@/components/copy-button';
import { buildDeepLinks, type LinkType } from '@/lib/deeplink';

export default function DeeplinkTool({ openTool }: ToolProps) {
  const [linkType, setLinkType] = useState<LinkType>('custom');
  const [schemeInput, setScheme] = useState('myapp');
  const [host, setHost] = useState('127.0.0.1:8081');
  const [path, setPath] = useState('/profile');
  const [params, setParams] = useState('userId=123\nref=email');
  const [domain, setUniversalDomain] = useState('myapp.com');

  const { links: urls, scheme, host: universalDomain, error } = buildDeepLinks(
    linkType, schemeInput, linkType === 'universal' ? domain : host, path, params,
  );

  const output = useRef<HTMLDivElement>(null);
  const changed = useRef('');
  function change(part: string, set: (value: string) => void) {
    return (value: string) => {
      changed.current = part;
      set(value);
    };
  }
  useLayoutEffect(() => {
    const part = changed.current;
    changed.current = '';
    if (!part) return;
    const animations = Array.from(output.current!.querySelectorAll(`[data-part="${part}"]`), node => {
      if (visible(node)) return play(node, {
        backgroundColor: ['color-mix(in srgb, var(--primary) 18%, transparent)', 'transparent'],
      }, { duration: 700, easing: 'ease-out' });
    });
    return () => animations.forEach(animation => animation?.cancel());
  }, [schemeInput, host, domain, path, params, linkType]);

  function linkText(url: string, custom: boolean) {
    if (url.length > 4096 || params.length > 4096) return url;
    const start = url.indexOf('://');
    const prefix = custom ? '' : universalDomain + (linkType === 'expo-go' ? '/--' : '');
    const route = url.slice(start + 3 + prefix.length);
    const [, pathname, query, hash] = /^([^?#]*)([^#]*)(.*)$/.exec(route)!;
    // Path can already contain a query before the params field appends to it.
    const added = params.split('\n').filter(line => line.split('=', 1)[0].trim()).length;
    let pathEnd = query.length;
    for (let i = 0; i < added; i++) pathEnd = Math.max(0, query.lastIndexOf('&', pathEnd - 1));
    return <>
      <span data-part={custom ? 'scheme' : undefined}>{url.slice(0, start)}</span>://
      {!custom && <><span data-part="host">{universalDomain}</span>{prefix.slice(universalDomain.length)}</>}
      <span data-part="path">{pathname}{query.slice(0, pathEnd)}</span><span data-part="params">{query.slice(pathEnd)}</span><span data-part="path">{hash}</span>
    </>;
  }

  const expoConfig = useMemo(() => {
    return JSON.stringify({
      expo: {
        scheme: scheme,
        ...(linkType === 'universal' && {
          ios: { associatedDomains: [`applinks:${universalDomain}`] },
          android: { intentFilters: [{ action: 'VIEW', data: [{ scheme: 'https', host: universalDomain }], category: ['BROWSABLE', 'DEFAULT'] }] },
        }),
      },
    }, null, 2);
  }, [scheme, linkType, universalDomain]);

  const androidManifest = useMemo(() => {
    return `<intent-filter android:autoVerify="true">
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  ${linkType === 'universal' ? `<data android:scheme="https" android:host="${universalDomain}" />` : `<data android:scheme="${scheme}" />`}
</intent-filter>`;
  }, [scheme, linkType, universalDomain]);

  const iosPlist = useMemo(() => {
    return `<key>CFBundleURLTypes</key>
<array>
  <dict>
    <key>CFBundleURLSchemes</key>
    <array>
      <string>${scheme}</string>
    </array>
  </dict>
</array>`;
  }, [scheme]);

  const iosEntitlements = useMemo(() => {
    if (linkType !== 'universal') return null;
    return `<key>com.apple.developer.associated-domains</key>
<array>
  <string>applinks:${universalDomain}</string>
</array>`;
  }, [linkType, universalDomain]);

  // Quote the URL for the local shell and, for adb, the device shell as well.
  const target = (urls[0]?.url || '').replace(/'/g, '%27');
  const testCommands = {
    ios: `xcrun simctl openurl booted '${target}'`,
    android: `adb shell am start -W -a android.intent.action.VIEW -d '"${target.replace(/[$`\\]/g, '\\$&')}"'`,
    expo: `npx uri-scheme open '${target}' --ios`,
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <ToolCard className="p-6 space-y-5">
        <ChoiceGroup aria-label="Link type" className="flex gap-2 flex-wrap">
          {([
            { id: 'custom' as const, label: 'Custom scheme' },
            { id: 'expo-go' as const, label: 'Expo Go' },
            { id: 'universal' as const, label: 'Universal link' },
          ]).map((t) => (
            <button
              key={t.id} aria-pressed={linkType === t.id}
              onClick={() => setLinkType(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                linkType === t.id ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'
              }`}
            >
              {t.label}
            </button>
          ))}
        </ChoiceGroup>

        <Field label="Scheme" value={schemeInput} onChange={change('scheme', setScheme)} placeholder="myapp" />
        {linkType === 'expo-go' && (
          <Field label="Dev server host" value={host} onChange={change('host', setHost)} placeholder="127.0.0.1:8081" />
        )}
        {linkType === 'universal' && (
          <Field label="Domain" value={domain} onChange={change('host', setUniversalDomain)} placeholder="myapp.com" />
        )}
        <Field label="Path" value={path} onChange={change('path', setPath)} placeholder="/profile" />
        <div>
          <label className="text-xs text-muted-foreground">Query params (key=value, one per line)</label>
          <textarea
            aria-label="Query params"
            value={params}
            onChange={(e) => change('params', setParams)(e.target.value)}
            rows={4}
            className="w-full mt-1 px-3 py-2 rounded-lg bg-secondary font-mono text-sm focus:outline-none resize-none"
            placeholder="userId=123&#10;ref=email"
          />
        </div>
      </ToolCard>

      <div ref={output} className="space-y-4">
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <>
        {urls.map((item) => (
          <ToolCard minHeight="min-h-0" key={item.label} className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
              <div className="flex items-center gap-2">
                <button className="inline-flex items-center gap-1.5 text-xs text-primary" onClick={() => openTool?.('qr', { text: item.url })}><QrCode size={15} />QR code</button>
                <CopyButton text={item.url} size={14} />
              </div>
            </div>
            <p className="text-sm font-mono break-all text-primary">{linkText(item.url, item === urls.at(-1))}</p>
          </ToolCard>
        ))}

        <ToolCard minHeight="min-h-0" className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground">app.json snippet</span>
            <CopyButton text={expoConfig} size={14} />
          </div>
          <pre className="text-xs font-mono overflow-auto max-h-48 text-foreground/70">{expoConfig}</pre>
        </ToolCard>

        <ToolCard minHeight="min-h-0" className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground">AndroidManifest.xml snippet</span>
            <CopyButton text={androidManifest} size={14} />
          </div>
          <pre className="text-xs font-mono overflow-auto max-h-48 text-foreground/70">{androidManifest}</pre>
        </ToolCard>

        <ToolCard minHeight="min-h-0" className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground">Info.plist snippet</span>
            <CopyButton text={iosPlist} size={14} />
          </div>
          <pre className="text-xs font-mono overflow-auto max-h-48 text-foreground/70">{iosPlist}</pre>
        </ToolCard>

        {iosEntitlements && (
          <ToolCard minHeight="min-h-0" className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-muted-foreground">Entitlements.plist snippet</span>
              <CopyButton text={iosEntitlements} size={14} />
            </div>
            <pre className="text-xs font-mono overflow-auto max-h-48 text-foreground/70">{iosEntitlements}</pre>
          </ToolCard>
        )}

        <ToolCard minHeight="min-h-0" className="p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-foreground">Test Commands</span>
          </div>
          <div className="space-y-3 mt-2">
            <div className="flex items-center justify-between bg-secondary/50 p-2 rounded-md">
              <span className="text-xs font-mono text-primary truncate mr-4">{testCommands.ios}</span>
              <CopyButton text={testCommands.ios} size={14} />
            </div>
            <div className="flex items-center justify-between bg-secondary/50 p-2 rounded-md">
              <span className="text-xs font-mono text-primary truncate mr-4">{testCommands.android}</span>
              <CopyButton text={testCommands.android} size={14} />
            </div>
            <div className="flex items-center justify-between bg-secondary/50 p-2 rounded-md">
              <span className="text-xs font-mono text-primary truncate mr-4">{testCommands.expo}</span>
              <CopyButton text={testCommands.expo} size={14} />
            </div>
          </div>
        </ToolCard>
        </>}
      </div>
    </div>
  );
}

function Field({
  label, value, onChange, placeholder,
}: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string;
}) {
  return (
    <div>
      <label className="text-xs text-muted-foreground">{label}</label>
      <input
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full mt-1 px-3 py-2 rounded-lg bg-secondary font-mono text-sm focus:outline-none focus:ring-1 focus:ring-primary"
      />
    </div>
  );
}
