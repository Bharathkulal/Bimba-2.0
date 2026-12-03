import React, { useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Link2,
  Undo2,
  Redo2,
  Unlink,
} from 'lucide-react';

export default function TipTapField({
  value = '',
  onChange,
  placeholder = 'Write concise, metric-driven bullet points...',
  minHeightClass = 'min-h-[120px]',
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-[#E5C34B] underline',
          rel: 'noopener noreferrer',
        },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    content: value || '',
    editorProps: {
      attributes: {
        class: `prose prose-invert prose-sm max-w-none focus:outline-none px-3.5 py-2.5 text-sm text-white leading-relaxed ${minHeightClass} [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_li_p]:my-0.5`,
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      const normalized = html === '<p></p>' ? '' : html;
      if (onChange) onChange(normalized);
    },
  });

  // Sync external updates (e.g., AI Assistant accept or initial load)
  useEffect(() => {
    if (!editor) return;
    const currentHtml = editor.getHTML() === '<p></p>' ? '' : editor.getHTML();
    const incoming = value || '';
    if (currentHtml !== incoming) {
      editor.commands.setContent(incoming, false);
    }
  }, [value, editor]);

  if (!editor) {
    return (
      <div className={`rounded-xl bg-[#0B0B0B] border border-[#292929] p-3 text-xs text-[#666666] ${minHeightClass}`}>
        Loading editor...
      </div>
    );
  }

  const handleSetLink = () => {
    const prevUrl = editor.getAttributes('link').href || '';
    const url = window.prompt('Enter link URL (https://...):', prevUrl);
    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    const cleanUrl = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    editor.chain().focus().extendMarkRange('link').setLink({ href: cleanUrl }).run();
  };

  const ToolbarBtn = ({ active, disabled, onClick, title, children }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
        active
          ? 'bg-[#292315] text-[#E5C34B] border border-[#E5C34B]/40'
          : 'text-[#A1A1A1] hover:text-white hover:bg-[#1F1F1F] border border-transparent'
      }`}
    >
      {children}
    </button>
  );

  return (
    <div className="rounded-xl bg-[#0B0B0B] border border-[#292929] focus-within:border-[#E5C34B]/60 transition-colors overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5 bg-[#141414] border-b border-[#252525]">
        <ToolbarBtn
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold"
        >
          <Bold className="w-3.5 h-3.5" />
        </ToolbarBtn>
        <ToolbarBtn
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic"
        >
          <Italic className="w-3.5 h-3.5" />
        </ToolbarBtn>
        <ToolbarBtn
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Underline"
        >
          <UnderlineIcon className="w-3.5 h-3.5" />
        </ToolbarBtn>

        <div className="w-px h-4 bg-[#292929] mx-1" />

        <ToolbarBtn
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Bullet List"
        >
          <List className="w-3.5 h-3.5" />
        </ToolbarBtn>
        <ToolbarBtn
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Numbered List"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </ToolbarBtn>

        <div className="w-px h-4 bg-[#292929] mx-1" />

        <ToolbarBtn active={editor.isActive('link')} onClick={handleSetLink} title="Insert Link">
          <Link2 className="w-3.5 h-3.5" />
        </ToolbarBtn>
        {editor.isActive('link') && (
          <ToolbarBtn
            active={false}
            onClick={() => editor.chain().focus().unsetLink().run()}
            title="Remove Link"
          >
            <Unlink className="w-3.5 h-3.5" />
          </ToolbarBtn>
        )}

        <div className="ml-auto flex items-center gap-1">
          <ToolbarBtn
            active={false}
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
            title="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </ToolbarBtn>
          <ToolbarBtn
            active={false}
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
            title="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </ToolbarBtn>
        </div>
      </div>

      {/* Editor Surface */}
      <EditorContent editor={editor} />
    </div>
  );
}
