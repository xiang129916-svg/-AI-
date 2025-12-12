// src/routes/page.tsx

import type React from 'react';
// 修正导入路径：从 routes 目录退一级到 src/，再进入 components 目录。
import Interface from '../components/Interface';

/**
 * 根路由页面组件。
 * 职责：导入并渲染核心聊天界面，并确保容器占满整个视口，
 * 以便 Interface.tsx 中的 flex 布局能正常工作。
 */
const Page: React.FC = () => {
  return (
    // 使用 style 确保容器占满整个视口，覆盖掉可能存在的默认边距。
    <div style={{ height: '100vh', width: '100vw', margin: 0, padding: 0 }}>
      <Interface />
    </div>
  );
};

// 确保只导出一个默认组件
export default Page;

// **注意：请确保您已经删除了文件中所有其他组件定义，如 HomePage 和 Index，以避免多重默认导出错误。**
