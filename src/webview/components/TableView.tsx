import * as React from 'react';
import { useState, useEffect, useRef } from 'react';
import { renameYamlKey, setYamlValue } from '../utils/yamlEdit';
import { EditableKeyCell } from './EditableKeyCell';
import { EditableCell } from './EditableCell';

interface TableViewProps {
  data: any;
  vscodeApi: {
    postMessage: (message: any) => void;
    getState: () => any;
    setState: (state: any) => void;
  };
  yamlContent: string;
  documentUri: string;
}

interface NestedTableProps {
  data: any;
  level: number;
  path?: string[];
  onEditValue: (path: string[], newValue: any) => void;
  onEditKey: (path: string[], oldKey: string, newKey: string) => void;
}

export const TableView: React.FC<TableViewProps> = ({ data, vscodeApi, yamlContent, documentUri }) => {
  // 保存状態の管理
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // The last YAML sent for saving that the preview has not caught up with yet.
  // The next edit is built on it, so a quick second edit cannot undo the first.
  const pendingRef = useRef<{ uri: string; yaml: string } | null>(null);

  useEffect(() => {
    if (pendingRef.current && (pendingRef.current.yaml === yamlContent || pendingRef.current.uri !== documentUri)) {
      pendingRef.current = null;
    }
  }, [yamlContent, documentUri]);
  
  // VSCodeからのメッセージを処理
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const message = event.data;
      
      if (message.command === 'saveComplete') {
        setIsSaving(false);
        
        if (!message.success) {
          // Later edits were built on the rejected one; start again from the file.
          pendingRef.current = null;
          setSaveError(message.error || 'Failed to save changes');
          setTimeout(() => setSaveError(null), 5000); // 5秒後にエラーメッセージを消す
        }
      }
    };
    
    // イベントリスナーを追加
    window.addEventListener('message', handleMessage);
    
    // クリーンアップ関数
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  // 保存状態が長時間続く場合のタイムアウト
  useEffect(() => {
    let timeoutId: number | null = null;
    
    if (isSaving) {
      // 保存中の状態が8秒以上続いたら自動的にリセット
      timeoutId = window.setTimeout(() => {
        setIsSaving(false);
        setSaveError('保存の応答がタイムアウトしました。変更が反映されているか確認してください。');
        setTimeout(() => setSaveError(null), 5000);
      }, 8000);
    }
    
    return () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [isSaving]);

  const sendUpdate = (buildYaml: (base: string) => string, label: string) => {
    try {
      const pending = pendingRef.current;
      const base = pending && pending.uri === documentUri ? pending.yaml : yamlContent;
      const updatedYaml = buildYaml(base);
      if (updatedYaml === base) {
        return;
      }
      pendingRef.current = { uri: documentUri, yaml: updatedYaml };
      setIsSaving(true);
      setSaveError(null);
      vscodeApi.postMessage({ command: 'updateYaml', content: updatedYaml, base, uri: documentUri });
    } catch (err) {
      console.error(`Failed to update YAML ${label}:`, err);
      setIsSaving(false);
      setSaveError(`Failed to update ${label}: ` + String(err));
      setTimeout(() => setSaveError(null), 5000);
    }
  };

  const updateYamlKey = (path: string[], oldKey: string, newKey: string) => {
    sendUpdate(base => renameYamlKey(base, path, oldKey, newKey), 'key');
  };

  const updateYamlValue = (path: string[], newValue: any) => {
    sendUpdate(base => setYamlValue(base, path, newValue), 'value');
  };

  // Must come after every hook so the hook order never depends on the data.
  if (data === null || data === undefined) {
    return <div className="table-view-empty">No valid data to display</div>;
  }

  return (
    <div className="table-view">
      
      <NestedTable 
        data={data} 
        level={0} 
        onEditValue={updateYamlValue} 
        onEditKey={updateYamlKey}
      />
      
      {/* 保存中インジケータ */}
      {isSaving && (
        <div className="save-indicator">
          保存中...
        </div>
      )}
      
      {/* エラーインジケータ */}
      {saveError && (
        <div className="error-indicator">
          エラー: {saveError}
        </div>
      )}
    </div>
  );
};

// ネストされたテーブルを表示するコンポーネント
const NestedTable: React.FC<NestedTableProps> = ({ data, level, path = [], onEditValue, onEditKey }) => {
  // シンプルな値の表示
  const renderSimpleValue = (value: any, currentPath: string[]): React.ReactNode => {
    return <EditableCell value={value} path={currentPath} onSave={onEditValue} />;
  };

  // 配列アイテムの表示
  const renderArrayItems = (items: any[], currentPath: string[]): React.ReactNode => {
    // すべての項目が文字列のときはバレットリストで表示
    if (items.length > 0 && items.every(item => typeof item === 'string')) {
      return (
        <ul className="bullet-list">
          {items.map((item, index) => (
            <li key={index} className="bullet-item">
              {renderSimpleValue(item, [...currentPath, index.toString()])}
            </li>
          ))}
        </ul>
      );
    }
    
    // 配列内の要素がオブジェクトのときは、専用の処理
    if (items.length > 0 && items.every(item => typeof item === 'object' && item !== null)) {
      return (
        <div className="array-items">
          {items.map((item, index) => (
            <div key={index} className="array-item">
              <NestedTable 
                data={item} 
                level={level + 1} 
                path={[...currentPath, index.toString()]} 
                onEditValue={onEditValue}
                onEditKey={onEditKey} 
              />
            </div>
          ))}
        </div>
      );
    }

    // 混合タイプの配列
    return (
      <div className="array-items">
        {items.map((item, index) => (
          <div key={index} className="array-item">
            {typeof item === 'object' && item !== null ? (
              <NestedTable 
                data={item} 
                level={level + 1} 
                path={[...currentPath, index.toString()]} 
                onEditValue={onEditValue}
                onEditKey={onEditKey}
              />
            ) : (
              renderSimpleValue(item, [...currentPath, index.toString()])
            )}
          </div>
        ))}
      </div>
    );
  };

  // 同じキーを持つデータを結合して整理
  const organizeData = (data: any): Map<string, any[]> => {
    const result = new Map<string, any[]>();
    
    if (Array.isArray(data)) {
      // 配列の場合は特別処理
      result.set('(array)', [data]);
      return result;
    }
    
    if (typeof data !== 'object' || data === null) {
      // プリミティブ値の場合
      result.set('(value)', [data]);
      return result;
    }
    
    // オブジェクトの場合、キーごとにグループ化
    for (const key in data) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        const value = data[key];
        if (!result.has(key)) {
          result.set(key, []);
        }
        result.get(key)!.push(value);
      }
    }
    
    return result;
  };
  
  // データが無効な場合
  if (data === null || data === undefined) {
    return <span className="undefined-value">undefined</span>;
  }
  
  // データの整理
  const organizedData = organizeData(data);
  
  // 配列の場合の特別処理
  if (organizedData.has('(array)') && Array.isArray(data)) {
    return <>{renderArrayItems(data, path)}</>;
  }
  
  // プリミティブ値の場合
  if (organizedData.has('(value)')) {
    return <>{renderSimpleValue(data, path)}</>;
  }
  
  // 特定の配列表示パターン（supported_formatsなど）を検出
  const isSpecialFormatArray = (key: string, value: any): boolean => {
    return key === 'supported_formats' && Array.isArray(value) && value.length > 0;
  };
  
  // テーブルの表示
  return (
    <table className="yaml-table">
      <tbody className={`level-${level}`}>
        {Array.from(organizedData.entries()).map(([key, values]) => (
          <tr key={key}>
            <td className="key-cell">
              {key !== '(array)' && key !== '(value)' ? (
                <EditableKeyCell 
                  keyName={key} 
                  path={path} 
                  onSave={onEditKey} 
                />
              ) : (
                key
              )}
            </td>
            <td className="value-cell">
              {values.map((value, index) => (
                <div key={index}>
                  {isSpecialFormatArray(key, value) ? (
                    <ul className="bullet-list">
                      {Array.isArray(value) && value.map((item, itemIndex) => (
                        <li key={itemIndex} className="bullet-item">
                          {renderSimpleValue(item, [...path, key, itemIndex.toString()])}
                        </li>
                      ))}
                    </ul>
                  ) : typeof value === 'object' && value !== null ? (
                    <div className="nested-table-container">
                      <NestedTable 
                        data={value} 
                        level={level + 1} 
                        path={[...path, key]} 
                        onEditValue={onEditValue}
                        onEditKey={onEditKey}
                      />
                    </div>
                  ) : (
                    renderSimpleValue(value, [...path, key])
                  )}
                  {index < values.length - 1 && <hr />}
                </div>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}; 