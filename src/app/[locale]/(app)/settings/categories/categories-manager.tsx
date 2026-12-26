"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { notify } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { categorySchema, type CategoryInput } from "@/lib/schemas/category";
import {
  deleteCategory,
  loadDefaultCategories,
  saveCategory,
} from "@/server/actions/categories";
import { NativeSelect } from "@/components/ui/native-select";

interface Row extends CategoryInput {
  id: string;
}

export function CategoriesManager({
  categories,
  locale,
}: {
  categories: Row[];
  locale: string;
}) {
  const t = useTranslations("Categories");
  const ask = useConfirm();
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [pending, start] = useTransition();
  const name = (c: Row) => (locale === "es" ? c.nameEs : c.nameEn);

  // Parents first, each followed by its children.
  const roots = categories.filter((c) => !c.parentId);
  const ordered = roots.flatMap((r) => [
    { row: r, depth: 0 },
    ...categories
      .filter((c) => c.parentId === r.id)
      .map((c) => ({ row: c, depth: 1 })),
  ]);

  return (
    <>
      <div className="flex gap-2">
        <Button onClick={() => setEditing("new")}>{t("add")}</Button>
        {categories.length === 0 && (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => start(() => loadDefaultCategories())}
          >
            {t("loadDefaults")}
          </Button>
        )}
      </div>
      {categories.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("name")}</TableHead>
              <TableHead>{t("kind")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordered.map(({ row, depth }) => (
              <TableRow key={row.id}>
                <TableCell className={depth ? "pl-8" : "font-medium"}>
                  {row.color && (
                    <span
                      className="mr-2 inline-block size-2 rounded-full"
                      style={{ background: row.color }}
                    />
                  )}
                  {name(row)}
                </TableCell>
                <TableCell>{t(`kinds.${row.kind}`)}</TableCell>
                <TableCell className="space-x-2 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditing(row)}
                  >
                    {t("edit")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={async () => {
                      if (
                        !(await ask({
                          title: t("confirmDelete"),
                          confirmLabel: t("delete"),
                          destructive: true,
                        }))
                      )
                        return;
                      start(async () => {
                        const r = await deleteCategory(row.id);
                        notify(r.ok, t("deleted"), t("deleteFailed"));
                      });
                    }}
                  >
                    {t("delete")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t("add") : t("edit")}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <CategoryForm
              key={editing === "new" ? "new" : editing.id}
              row={editing === "new" ? null : editing}
              parents={roots}
              locale={locale}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CategoryForm({
  row,
  parents,
  locale,
  onDone,
}: {
  row: Row | null;
  parents: Row[];
  locale: string;
  onDone: () => void;
}) {
  const t = useTranslations("Categories");
  const form = useForm<CategoryInput>({
    resolver: zodResolver(categorySchema),
    defaultValues: row ?? {
      nameEn: "",
      nameEs: "",
      kind: "expense",
      parentId: null,
      color: null,
      isInvestment: false,
    },
  });

  const submit = form.handleSubmit(async (values) => {
    const r = await saveCategory(row?.id ?? null, values);
    notify(r.ok, t("saved"), t("saveFailed"));
    if (r.ok) onDone();
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t("nameEn")}
        <Input {...form.register("nameEn")} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("nameEs")}
        <Input {...form.register("nameEs")} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("kind")}
        <NativeSelect size="sm" {...form.register("kind")}>
          <option value="expense">{t("kinds.expense")}</option>
          <option value="income">{t("kinds.income")}</option>
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("parent")}
        <NativeSelect
          size="sm"
          {...form.register("parentId", {
            setValueAs: (v) => (v === "" ? null : v),
          })}
        >
          <option value="">—</option>
          {parents
            .filter((p) => p.id !== row?.id)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {locale === "es" ? p.nameEs : p.nameEn}
              </option>
            ))}
        </NativeSelect>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("color")}
        <input
          type="color"
          defaultValue={row?.color ?? "#64748b"}
          onChange={(e) => form.setValue("color", e.target.value)}
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          {...form.register("isInvestment")}
        />
        <span>
          {t("isInvestment")}
          <span className="block text-muted-foreground">
            {t("isInvestmentHelp")}
          </span>
        </span>
      </label>
      <Button type="submit" loading={form.formState.isSubmitting}>
        {t("save")}
      </Button>
    </form>
  );
}
