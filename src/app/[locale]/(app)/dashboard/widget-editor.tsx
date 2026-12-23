"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Settings2, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FX_MAJORS } from "@/lib/fx-majors";
import {
  CRYPTO_ASSETS,
  DEFAULT_WIDGETS,
  SPECIAL_MARKETS,
  widgetPrefsSchema,
  type WidgetPrefs,
} from "@/lib/schemas/widgets";
import { updateWidgets } from "@/server/actions/settings";

const MAX = 8;

function SortableRow({
  id,
  name,
  dragLabel,
  removeLabel,
  onRemove,
}: {
  id: string;
  name: string;
  dragLabel: string;
  removeLabel: string;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-1 rounded-lg border bg-popover px-2 py-1 text-sm ${
        isDragging ? "relative z-10 shadow-md" : ""
      }`}
    >
      {/* Only the handle drags, so scrolling and the × stay usable on touch. */}
      <button
        type="button"
        aria-label={dragLabel}
        className="cursor-grab touch-none p-1 text-muted-foreground hover:text-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <span className="mr-auto font-medium">{name}</span>
      <button
        type="button"
        aria-label={removeLabel}
        className="p-1 text-muted-foreground hover:text-foreground"
        onClick={onRemove}
      >
        <X className="size-3.5" />
      </button>
    </li>
  );
}

/** The gear on a dashboard card: opens a dialog to pick that card's tickers or tokens. */
export function WidgetEditor({
  kind,
  prefs,
}: {
  kind: "markets" | "crypto" | "currencies";
  prefs: WidgetPrefs;
}) {
  const t = useTranslations("Dashboard");
  const [open, setOpen] = useState(false);
  const [markets, setMarkets] = useState(prefs.markets);
  const [crypto, setCrypto] = useState(prefs.crypto);
  const [currencies, setCurrencies] = useState(prefs.currencies);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();

  const onOpenChange = (next: boolean) => {
    // Every opening starts from what is saved, discarding abandoned edits.
    if (next) {
      setMarkets(prefs.markets);
      setCrypto(prefs.crypto);
      setCurrencies(prefs.currencies);
      setDraft("");
    }
    // Closing mid-save would drop the result of the request.
    if (!next && pending) return;
    setOpen(next);
  };

  const label = (s: string) => (s === "RIESGO" ? t("widgetRisk") : s);

  const add = (raw: string) => {
    const parsed = widgetPrefsSchema.shape.markets.safeParse([raw]);
    if (!parsed.success) return toast.error(t("widgetInvalidTicker"));
    const sym = parsed.data[0];
    if (markets.includes(sym) || markets.length >= MAX) return;
    setMarkets([...markets, sym]);
    setDraft("");
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setMarkets((m) =>
      arrayMove(m, m.indexOf(String(active.id)), m.indexOf(String(over.id))),
    );
  };

  // Catalog order keeps the card stable however the boxes were ticked.
  const toggle = (code: string, on: boolean) =>
    setCrypto(
      CRYPTO_ASSETS.map((a) => a.code).filter((c) =>
        c === code ? on : crypto.includes(c),
      ),
    );

  const toggleCurrency = (code: string, on: boolean) =>
    setCurrencies(
      FX_MAJORS.map((m) => m.currency as string).filter((c) =>
        c === code ? on : currencies.includes(c),
      ),
    );

  const save = () =>
    start(async () => {
      const r = await updateWidgets(
        kind === "markets"
          ? { markets }
          : kind === "crypto"
            ? { crypto }
            : { currencies },
      );
      if (r.ok) {
        toast.success(t("widgetSaved"));
        setOpen(false);
      } else if (r.error === "unavailable") toast.error(t("widgetUnavailable"));
      else if (r.error === "unknownTicker")
        toast.error(t("widgetUnknownTicker", { ticker: r.ticker }));
      else toast.error(t("widgetError"));
    });

  const missingSpecials = SPECIAL_MARKETS.filter((s) => !markets.includes(s));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        aria-label={t("configure")}
        title={t("configure")}
        className="ml-auto text-muted-foreground hover:text-foreground"
      >
        <Settings2 className="size-4" />
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {kind === "markets"
              ? t("widgetEditMarkets")
              : kind === "crypto"
                ? t("widgetEditCrypto")
                : t("widgetEditCurrencies")}
          </DialogTitle>
          <DialogDescription>
            {kind === "markets"
              ? t("widgetHelp", { max: MAX })
              : kind === "crypto"
                ? t("widgetHelpCrypto", { max: MAX })
                : t("widgetHelpCurrencies")}
          </DialogDescription>
        </DialogHeader>

        {/* Locked while saving, so edits made after the snapshot cannot be lost. */}
        <fieldset disabled={pending} className="contents">
          {kind === "markets" ? (
            <div className="flex flex-col gap-3">
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
              >
                <SortableContext
                  items={markets}
                  strategy={verticalListSortingStrategy}
                >
                  <ul className="flex flex-col gap-1">
                    {markets.map((s) => (
                      <SortableRow
                        key={s}
                        id={s}
                        name={label(s)}
                        dragLabel={t("widgetDrag", { name: label(s) })}
                        removeLabel={t("widgetRemove", { name: label(s) })}
                        onRemove={() =>
                          setMarkets(markets.filter((m) => m !== s))
                        }
                      />
                    ))}
                  </ul>
                </SortableContext>
              </DndContext>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  add(draft);
                }}
              >
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t("widgetTickerPlaceholder")}
                  aria-label={t("widgetTickerPlaceholder")}
                  disabled={markets.length >= MAX}
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={!draft.trim() || markets.length >= MAX}
                >
                  {t("widgetAdd")}
                </Button>
              </form>
              {missingSpecials.length > 0 && (
                <div className="flex flex-wrap gap-2 text-sm">
                  {missingSpecials.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="rounded-full border border-dashed px-2.5 py-1 text-muted-foreground hover:text-foreground"
                      disabled={markets.length >= MAX}
                      onClick={() => add(s)}
                    >
                      + {label(s)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : kind === "currencies" ? (
            <ul className="grid grid-cols-2 gap-2">
              {FX_MAJORS.map((m) => (
                <li key={m.currency}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={currencies.includes(m.currency)}
                      onChange={(e) =>
                        toggleCurrency(m.currency, e.target.checked)
                      }
                    />
                    <span>
                      {m.currency}
                      <span className="ml-1 text-muted-foreground">
                        {t(`fxMajors.${m.currency}`)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="grid grid-cols-2 gap-2">
              {CRYPTO_ASSETS.map((a) => (
                <li key={a.code}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={crypto.includes(a.code)}
                      disabled={
                        !crypto.includes(a.code) && crypto.length >= MAX
                      }
                      onChange={(e) => toggle(a.code, e.target.checked)}
                    />
                    <Image
                      src={a.logo}
                      alt=""
                      width={20}
                      height={20}
                      className="size-5 rounded-full"
                    />
                    <span>
                      {a.code}
                      <span className="ml-1 text-muted-foreground">
                        {a.name}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (kind === "markets") setMarkets(DEFAULT_WIDGETS.markets);
              else if (kind === "crypto") setCrypto(DEFAULT_WIDGETS.crypto);
              else setCurrencies(DEFAULT_WIDGETS.currencies);
            }}
          >
            {t("widgetReset")}
          </Button>
          <Button loading={pending} onClick={save}>
            {t("widgetSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
