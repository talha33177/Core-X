import { useEffect, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, RemoveFormatting, Strikethrough, Underline, Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";

function Btn({ on, active, children, label, disabled }: { on: () => void; active?: boolean; children: React.ReactNode; label: string; disabled?: boolean }) {
  return (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={on} disabled={disabled} title={label} aria-label={label}
      className={cn("grid size-8 place-items-center rounded-lg text-stone-600 transition hover:bg-stone-100 disabled:opacity-30", active && "bg-ink text-white hover:bg-ink")}>
      {children}
    </button>
  );
}

function LinkControl({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const apply = () => {
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!url) chain.unsetLink().run();
    else chain.setLink({ href: /^(https?:|mailto:|tel:|\/)/.test(url) ? url : `https://${url}` }).run();
    setOpen(false);
  };
  return (
    <div className="relative">
      <Btn label="Link" active={editor.isActive("link")} on={() => { setUrl(editor.getAttributes("link").href ?? ""); setOpen((o) => !o); }}><Link2 className="size-4" /></Btn>
      {open && (
        <div className="absolute left-0 top-10 z-20 flex w-72 gap-2 rounded-xl border border-stone-200 bg-white p-2 shadow-xl">
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } if (e.key === "Escape") setOpen(false); }}
            placeholder="https://… or /pages/about" className="input input-sm flex-1" />
          <button type="button" className="btn btn-dark btn-sm rounded-lg! px-3" onClick={apply}>Set</button>
        </div>
      )}
    </div>
  );
}

export function RichText({ value, onChange, minHeight = 220 }: { value: string; onChange: (html: string) => void; minHeight?: number }) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: { openOnClick: false, autolink: true } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
    editorProps: { attributes: { class: "prose-cx max-w-none px-4 py-3 outline-none", style: `min-height:${minHeight}px` } },
  });

  // Load external content (e.g. after the product is fetched) without clobbering typing.
  useEffect(() => {
    if (editor && !editor.isFocused && value !== editor.getHTML() && !(value === "" && editor.isEmpty)) editor.commands.setContent(value || "", { emitUpdate: false });
  }, [value, editor]);

  if (!editor) return <div className="h-60 animate-pulse rounded-xl bg-stone-100" />;
  return (
    <div className="overflow-hidden rounded-[calc(var(--cx-radius)*0.7)] border border-line bg-white focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-stone-100 bg-stone-50/60 p-1.5">
        <Btn label="Bold" active={editor.isActive("bold")} on={() => editor.chain().focus().toggleBold().run()}><Bold className="size-4" /></Btn>
        <Btn label="Italic" active={editor.isActive("italic")} on={() => editor.chain().focus().toggleItalic().run()}><Italic className="size-4" /></Btn>
        <Btn label="Underline" active={editor.isActive("underline")} on={() => editor.chain().focus().toggleUnderline().run()}><Underline className="size-4" /></Btn>
        <Btn label="Strikethrough" active={editor.isActive("strike")} on={() => editor.chain().focus().toggleStrike().run()}><Strikethrough className="size-4" /></Btn>
        <span className="mx-1 h-5 w-px bg-stone-200" />
        <Btn label="Heading" active={editor.isActive("heading", { level: 2 })} on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="size-4" /></Btn>
        <Btn label="Subheading" active={editor.isActive("heading", { level: 3 })} on={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 className="size-4" /></Btn>
        <Btn label="Bullet list" active={editor.isActive("bulletList")} on={() => editor.chain().focus().toggleBulletList().run()}><List className="size-4" /></Btn>
        <Btn label="Numbered list" active={editor.isActive("orderedList")} on={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="size-4" /></Btn>
        <Btn label="Quote" active={editor.isActive("blockquote")} on={() => editor.chain().focus().toggleBlockquote().run()}><Quote className="size-4" /></Btn>
        <Btn label="Divider" on={() => editor.chain().focus().setHorizontalRule().run()}><Minus className="size-4" /></Btn>
        <LinkControl editor={editor} />
        <span className="mx-1 h-5 w-px bg-stone-200" />
        <Btn label="Align left" active={editor.isActive({ textAlign: "left" })} on={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft className="size-4" /></Btn>
        <Btn label="Align centre" active={editor.isActive({ textAlign: "center" })} on={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter className="size-4" /></Btn>
        <Btn label="Align right" active={editor.isActive({ textAlign: "right" })} on={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight className="size-4" /></Btn>
        <span className="mx-1 h-5 w-px bg-stone-200" />
        <Btn label="Clear formatting" on={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}><RemoveFormatting className="size-4" /></Btn>
        <Btn label="Undo" disabled={!editor.can().undo()} on={() => editor.chain().focus().undo().run()}><Undo2 className="size-4" /></Btn>
        <Btn label="Redo" disabled={!editor.can().redo()} on={() => editor.chain().focus().redo().run()}><Redo2 className="size-4" /></Btn>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
