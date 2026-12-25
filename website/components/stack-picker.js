"use client";

import { useId } from "react";
import { ExternalLinkIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { clearGroup, matchingPreset, presetSelection, toggle } from "@/lib/generate";
import { PRESETS, TOOLS } from "@/lib/stack-config";
import { cn } from "@/lib/utils";

const NONE = "none";
// 可以整組不選的類別。
const NONE_LABELS = { auth: "不需要登入", payment: "不需要收款" };

function groupByCategory(tools) {
  const groups = new Map();
  for (const tool of tools) groups.set(tool.category, [...(groups.get(tool.category) ?? []), tool]);
  return [...groups];
}

const MUST_HAVE = groupByCategory(TOOLS.filter((tool) => tool.tier === "must"));
const NICE_TO_HAVE = groupByCategory(TOOLS.filter((tool) => tool.tier === "nice"));

function ToolRow({ tool, control, htmlFor }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="flex h-6 items-center">{control}</span>
      <label
        htmlFor={htmlFor}
        className={cn("min-w-0 flex-1", tool.locked ? "cursor-default" : "cursor-pointer")}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{tool.name}</span>
          <Badge variant="outline" className="border-free/30 text-free">
            {tool.badge}
          </Badge>
          {tool.locked && <span className="text-xs text-muted-foreground">固定</span>}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">
          {tool.purpose}
          {tool.quota && <span className="block text-foreground/80">{tool.quota}</span>}
        </span>
      </label>
      <a
        href={tool.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${tool.name} 官方文件`}
        className="rounded-sm p-1.5 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ExternalLinkIcon className="size-4" />
      </a>
    </div>
  );
}

function CheckboxTool({ tool, selection, onChange }) {
  const id = useId();
  return (
    <ToolRow
      tool={tool}
      htmlFor={id}
      control={
        <Checkbox
          id={id}
          checked={selection.has(tool.id)}
          disabled={tool.locked}
          onCheckedChange={() => onChange(toggle(selection, tool.id), tool.id)}
        />
      }
    />
  );
}

function RadioTools({ category, tools, selection, onChange }) {
  const baseId = useId();
  const group = tools[0].group;
  const value = tools.find((tool) => selection.has(tool.id))?.id ?? NONE;

  return (
    <RadioGroup
      aria-label={category}
      value={value}
      onValueChange={(next) =>
        next === NONE ? onChange(clearGroup(selection, group), tools[0].id) : onChange(toggle(selection, next), next)
      }
      className="gap-0"
    >
      {tools.map((tool) => (
        <ToolRow
          key={tool.id}
          tool={tool}
          htmlFor={`${baseId}-${tool.id}`}
          control={<RadioGroupItem id={`${baseId}-${tool.id}`} value={tool.id} />}
        />
      ))}
      {NONE_LABELS[group] && (
        <div className="flex items-center gap-3 py-3">
          <RadioGroupItem id={`${baseId}-${NONE}`} value={NONE} />
          <label htmlFor={`${baseId}-${NONE}`} className="flex-1 cursor-pointer font-medium">
            {NONE_LABELS[group]}
          </label>
        </div>
      )}
    </RadioGroup>
  );
}

function ToolSection({ title, hint, groups, selection, notice, onChange }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      <div className="mt-4 divide-y border-y">
        {groups.map(([category, tools]) => (
          <div key={category} className="py-3">
            <h3 className="text-xs font-medium text-muted-foreground">
              {category}
              {tools.length > 1 && tools[0].group && "（擇一）"}
            </h3>
            {tools.length > 1 && tools[0].group ? (
              <RadioTools {...{ category, tools, selection, onChange }} />
            ) : (
              tools.map((tool) => <CheckboxTool key={tool.id} {...{ tool, selection, onChange }} />)
            )}
            <p role="status" className="text-sm">
              {tools.some((tool) => tool.id === notice.id) && notice.text}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function StackPicker({ selection, notice, onChange }) {
  const activePreset = matchingPreset(selection)?.id;

  return (
    <div className="space-y-12">
      <section>
        <h2 className="text-lg font-semibold">快速套用</h2>
        <div className="mt-4 grid gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={activePreset === preset.id}
              onClick={() => onChange(presetSelection(preset))}
              className="rounded-lg border px-4 py-3 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-foreground aria-pressed:bg-accent"
            >
              <span className="block font-medium">{preset.name}</span>
              <span className="block text-sm text-muted-foreground">{preset.description}</span>
            </button>
          ))}
        </div>
      </section>
      <ToolSection
        title="核心工具 Must-Have"
        hint="預設全選。小工具用不到的資料庫、登入與寄信可以取消。"
        groups={MUST_HAVE}
        {...{ selection, notice, onChange }}
      />
      <ToolSection
        title="加選功能 Nice-to-Have"
        hint="需要時再勾選，不確定就先不要選。"
        groups={NICE_TO_HAVE}
        {...{ selection, notice, onChange }}
      />
    </div>
  );
}
