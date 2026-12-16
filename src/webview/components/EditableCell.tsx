import * as React from 'react';
import { useState, useRef, useEffect } from 'react';
import { parseEditedScalar } from '../utils/yamlEdit';

interface EditableCellProps {
  value: any;
  path: string[];
  onSave: (path: string[], newValue: any) => void;
}

// 編集可能なセルコンポーネント
export const EditableCell: React.FC<EditableCellProps> = ({ value, path, onSave }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(value !== null && value !== undefined ? String(value) : '');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  // Guards against a second commit from the blur fired when the input unmounts.
  const editingRef = useRef(false);

  const handleDoubleClick = () => {
    setEditValue(value !== null && value !== undefined ? String(value) : '');
    editingRef.current = true;
    setIsEditing(true);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEditValue(e.target.value);
  };

  const finishEditing = (commit: boolean) => {
    if (!editingRef.current) {
      return;
    }
    editingRef.current = false;
    setIsEditing(false);
    if (!commit) {
      return;
    }
    const finalValue = parseEditedScalar(editValue, value);
    if (finalValue === value || (finalValue === null && value === undefined)) {
      return;
    }
    onSave(path, finalValue);
  };

  const handleBlur = () => finishEditing(true);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      finishEditing(true);
    } else if (e.key === 'Escape') {
      finishEditing(false);
    }
  };

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={editValue}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          padding: '8px',
          border: '1px solid var(--button-background)',
          borderRadius: '4px',
          fontFamily: 'inherit',
          fontSize: 'inherit',
          backgroundColor: 'var(--panel-background)',
          color: 'var(--text-color)'
        }}
      />
    );
  }

  const baseStyle = {
    cursor: 'pointer',
    padding: '4px 8px',
    borderRadius: '3px',
    display: 'inline-block',
    transition: 'background-color 0.15s ease'
  };

  if (typeof value === 'boolean') {
    return <span className="boolean-value" onDoubleClick={handleDoubleClick} style={baseStyle}>{value.toString()}</span>;
  }

  if (typeof value === 'number') {
    return <span className="number-value" onDoubleClick={handleDoubleClick} style={baseStyle}>{value}</span>;
  }

  if (typeof value === 'string') {
    if (value.length > 100) {
      return <span className="string-value" onDoubleClick={handleDoubleClick} style={baseStyle}>{value.substring(0, 100)}...</span>;
    }
    return <span className="string-value" onDoubleClick={handleDoubleClick} style={baseStyle}>{value}</span>;
  }

  if (value === null || value === undefined) {
    return <span className="undefined-value" onDoubleClick={handleDoubleClick} style={baseStyle}>undefined</span>;
  }

  return <span onDoubleClick={handleDoubleClick} style={baseStyle}>{String(value)}</span>;
}; 