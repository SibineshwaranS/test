import React, { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { sql, PostgreSQL } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';

export default function CodeEditor({
  language = 'python',
  value = '',
  onChange,
  readOnly = false,
  fontSize = 14,
  theme = 'dark',
}) {
  const extensions = useMemo(() => {
    if (language === 'java') return [java()];
    if (language === 'sql') return [sql({ dialect: PostgreSQL })];
    return [python()];
  }, [language]);

  return (
    <div
      className={`h-full w-full overflow-hidden text-sm ${
        theme === 'dark' ? 'bg-[#282c34]' : 'bg-white'
      }`}
      style={{ fontSize: `${fontSize}px` }}
    >
      <CodeMirror
        value={value}
        height="100%"
        theme={theme === 'dark' ? oneDark : 'light'}
        extensions={extensions}
        onChange={(val) => onChange && onChange(val)}
        readOnly={readOnly}
        basicSetup={{
          lineNumbers: true,
          highlightActiveLineGutter: true,
          highlightSpecialChars: true,
          foldGutter: true,
          indentOnInput: true,
          syntaxHighlighting: true,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: true,
          highlightActiveLine: true,
          tabSize: language === 'python' ? 4 : 4,
        }}
        className="h-full"
      />
    </div>
  );
}
