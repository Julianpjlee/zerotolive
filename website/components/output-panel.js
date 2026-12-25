"use client";

import { useMemo, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { SecretButton } from "@/components/secret-button";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  agentPrompt,
  agentsMd,
  deployMd,
  envExample,
  fitsTemplate,
  installCommands,
  notices,
  officialLinks,
} from "@/lib/generate";
import { DEPLOY_GUIDE, TEXT } from "@/lib/stack-config";

const LINKS = officialLinks();

function OfficialButton({ href, disabled = false, children }) {
  if (!href || disabled) {
    return (
      <Button variant="outline" disabled>
        {children}
        {!href && "・即將推出"}
      </Button>
    );
  }
  return (
    <Button variant="outline" asChild>
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    </Button>
  );
}

// 「Deploy with Vercel」只需要兩個值，這裡帶使用者一步一步準備。
function DeployGuide() {
  const { title, resendUrl, steps } = DEPLOY_GUIDE;
  return (
    <details className="rounded-lg border px-4 py-3 text-sm">
      <summary className="cursor-pointer rounded-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {title}
      </summary>
      <ol className="mt-3 list-decimal space-y-3 pl-5 text-muted-foreground">
        <li>
          {steps.secret}
          <SecretButton />
        </li>
        <li>
          {steps.resend}{" "}
          <a
            href={resendUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4 hover:text-foreground"
          >
            開啟 Resend 的 API Keys
          </a>
        </li>
        <li>{steps.deploy}</li>
        <li>{steps.after}</li>
      </ol>
    </details>
  );
}

function TextPreview({ text }) {
  return (
    <pre
      tabIndex={0}
      className="max-h-[60vh] overflow-auto rounded-lg border bg-muted/40 p-4 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <code>{text}</code>
    </pre>
  );
}

function CommandList({ commands }) {
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm">
        <TriangleAlertIcon className="size-4 shrink-0" />
        {TEXT.installWarning}
      </p>
      <ol className="divide-y rounded-lg border bg-muted/40">
        {commands.map((command) => (
          <li key={command} className="flex items-start gap-2 py-2 pr-2 pl-4">
            <pre className="min-w-0 flex-1 py-1.5 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
              <code>{command}</code>
            </pre>
            <CopyButton text={command} label="複製這行指令" iconOnly variant="ghost" size="icon-sm" />
          </li>
        ))}
      </ol>
    </div>
  );
}

export function OutputPanel({ selection }) {
  const [showPrompt, setShowPrompt] = useState(false);
  const fits = fitsTemplate(selection);
  const { prompt, commands, files } = useMemo(() => {
    const commands = installCommands(selection);
    return {
      prompt: agentPrompt(selection),
      commands,
      files: [
        { id: "agents", label: "AGENTS.md", text: agentsMd(selection) },
        { id: "install", label: "Install", text: `${commands.join("\n")}\n` },
        { id: "env", label: ".env.example", text: envExample(selection) },
        { id: "deploy", label: "DEPLOY.md", text: deployMd(selection) },
      ],
    };
  }, [selection]);

  return (
    <section
      aria-label="產出內容" id="result"
      className="min-w-0 scroll-mt-4 space-y-6 lg:sticky lg:top-4 lg:-m-1 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto lg:p-1"
    >
      <div className="space-y-3">
        <CopyButton text={prompt} label="複製給 AI" size="lg" className="w-full" onFail={() => setShowPrompt(true)} />
        <details
          open={showPrompt}
          onToggle={(event) => setShowPrompt(event.currentTarget.open)}
          className="space-y-3 text-sm"
        >
          <summary className="cursor-pointer rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
            查看會複製的完整內容
          </summary>
          {showPrompt && <TextPreview text={prompt} />}
        </details>
        <div className="grid gap-2 sm:grid-cols-2">
          <OfficialButton href={LINKS.template}>查看範本程式碼</OfficialButton>
          <OfficialButton href={LINKS.deploy} disabled={!fits}>Deploy with Vercel</OfficialButton>
        </div>
        {LINKS.template && (
          <p className="text-sm text-muted-foreground">
            {fits
              ? "範本內含核心工具，加選功能由 AI 另外安裝。「Deploy with Vercel」部署的是範本的最新版；「複製給 AI」的安裝指令使用固定版本。"
              : "目前的組合與範本不同，不能直接部署範本，請改用「複製給 AI」。"}
          </p>
        )}
        {LINKS.deploy && fits && <DeployGuide />}
        {notices(selection).map((notice) => (
          <p key={notice} role="note" className="flex gap-2 text-sm">
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
            {notice}
          </p>
        ))}
      </div>

      <Tabs defaultValue="agents" className="gap-4">
        <TabsList className="w-full justify-start overflow-x-auto">
          {files.map((file) => (
            <TabsTrigger key={file.id} value={file.id} className="text-xs sm:text-sm">
              {file.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {files.map((file) => (
          <TabsContent key={file.id} value={file.id} className="space-y-3">
            {file.id === "install" ? <CommandList commands={commands} /> : <TextPreview text={file.text} />}
            <CopyButton text={file.text} label="複製本頁" variant="outline" size="sm" />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  );
}
