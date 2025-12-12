import type React from 'react';
import { useEffect, useState, useRef } from 'react';

// 定义数据结构
interface Message {
  id: number;
  role: 'user' | 'model' | 'assistant';
  content: string;
}

interface Session {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
}

const Interface: React.FC = () => {
  const eventSourceRef = useRef<EventSource | null>(null);

  // 状态管理
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);

  const [userInput, setUserInput] = useState<string>('');
  const [thinkingText, setThinkingText] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  //  初始化加载
  useEffect(() => {
    const saved = localStorage.getItem('chat_sessions');
    if (saved) {
      const parsedSessions: Session[] = JSON.parse(saved);
      setSessions(parsedSessions);
      if (parsedSessions.length > 0) {
        setActiveSessionId(parsedSessions[0].id);
        setMessages(parsedSessions[0].messages);
      } else {
        createNewSession();
      }
    } else {
      createNewSession();
    }
  }, []);

  // 自动保存机制
  useEffect(() => {
    if (!activeSessionId || messages.length === 0) return;

    setSessions(prev => {
      const newSessions = prev.map(session => {
        if (session.id === activeSessionId) {
          let title = session.title;
          const firstUserMsg = messages.find(m => m.role === 'user');
          if (title === '新对话' && firstUserMsg) {
            title = firstUserMsg.content.slice(0, 20);
          }
          return { ...session, messages, title, updatedAt: Date.now() };
        }
        return session;
      });

      newSessions.sort((a, b) => b.updatedAt - a.updatedAt);

      localStorage.setItem('chat_sessions', JSON.stringify(newSessions));
      return newSessions;
    });
  }, [messages, activeSessionId]);

  // 功能函数

  const createNewSession = () => {
    const newId = Date.now().toString();
    const initialMsg: Message = { id: 1, role: 'model', content: '你好，我是你的AI助手，有什么可以帮你的吗？' };
    const newSession: Session = {
      id: newId,
      title: '新对话',
      messages: [initialMsg],
      updatedAt: Date.now()
    };

    setSessions(prev => [newSession, ...prev]);
    setActiveSessionId(newId);
    setMessages([initialMsg]);
    setIsStreaming(false);
    setThinkingText('');

    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  };

  // 切换会话功能
  const switchSession = (id: string) => {
    const target = sessions.find(s => s.id === id);
    if (target) {
      setActiveSessionId(id);
      setMessages(target.messages);
      setIsStreaming(false);
      setThinkingText('');
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    }
  };

  // 删除会话
  const deleteSession = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const newSessions = sessions.filter(s => s.id !== id);
    setSessions(newSessions);
    localStorage.setItem('chat_sessions', JSON.stringify(newSessions));

    if (id === activeSessionId) {
      if (newSessions.length > 0) {
        setActiveSessionId(newSessions[0].id);
        setMessages(newSessions[0].messages);
      } else {
        createNewSession();
      }
    }
  };
//相较于11.28增加的停止功能
  const handleStop = () => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setIsStreaming(false);
    setThinkingText('');
  };

  const handleSendMessage = async () => {
    const prompt = userInput.trim();
    if (!prompt) return;

    if (isStreaming || eventSourceRef.current) handleStop();

    const userMessage: Message = { id: Date.now(), role: 'user', content: prompt };
    const initialModelMessage: Message = { id: Date.now() + 1, role: 'model', content: '' };

    setMessages(prev => [...prev, userMessage, initialModelMessage]);
    setUserInput('');
    setIsStreaming(true);
    setThinkingText('');

    let receivedContent = '';

    try {
      const context = messages
        .filter(msg => msg.content.trim() !== '' && !(msg.id === 1 && msg.role === 'model'))
        .map(msg => ({
          role: msg.role === 'model' ? 'assistant' : 'user',
          content: msg.content
        }));

      const queryParams = new URLSearchParams();
      queryParams.append('prompt', prompt);
      queryParams.append('context', JSON.stringify(context));

      const eventSource = new EventSource(`/api/chat?${queryParams.toString()}`);
      eventSourceRef.current = eventSource;

      eventSource.onmessage = event => {
        const data = JSON.parse(event.data);
        if (data.type === 'thinking') setThinkingText(data.text);
        if (data.type === 'content') {
          receivedContent += data.text;
          setMessages(prev => prev.map(msg => msg.id === initialModelMessage.id ? { ...msg, content: receivedContent } : msg));
        }
      };

      eventSource.onerror = error => {
        if (eventSourceRef.current) {
            console.error('SSE 结束:', error);
            eventSource.close();
            eventSourceRef.current = null;
        }
        setIsStreaming(false);
        setThinkingText('');
      };
    } catch (error) {
      console.error('启动失败:', error);
      setIsStreaming(false);
    }
  };


  const styles: Record<string, React.CSSProperties> = {
    container: { display: 'flex', height: '100vh', width: '100%', position: 'relative', overflow: 'hidden' },
    sidebar: {
      width: isSidebarOpen ? '260px' : '0',
      transition: 'width 0.3s ease',
      borderRight: '1px solid #e5e5e5',
      backgroundColor: '#f7f7f8',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      flexShrink: 0
    },
    newChatBtn: {
      margin: '10px',
      padding: '10px',
      border: '1px solid #d9d9e3',
      borderRadius: '5px',
      backgroundColor: 'white',
      cursor: 'pointer',
      textAlign: 'left',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      fontSize: '14px',
      color: '#333'
    },
    sessionList: { flex: 1, overflowY: 'auto', padding: '10px' },
    sessionItem: {
      padding: '10px',
      borderRadius: '5px',
      cursor: 'pointer',
      marginBottom: '5px',
      fontSize: '14px',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      color: '#333'
    },
    activeSession: { backgroundColor: '#e0e0e0' },
    deleteBtn: {
      background: 'none', border: 'none', color: '#999', cursor: 'pointer', fontSize: '12px', padding: '0 5px'
    },

    chatArea: { flex: 1, display: 'flex', flexDirection: 'column', padding: '20px', position: 'relative' },
    messagesDisplay: { flex: 1, overflowY: 'auto', marginBottom: '10px', display: 'flex', flexDirection: 'column' },
    messageUser: { alignSelf: 'flex-end', margin: '5px 0', padding: '10px', backgroundColor: '#e0f7fa', borderRadius: '10px', maxWidth: '70%' },
    messageModel: { alignSelf: 'flex-start', margin: '5px 0', padding: '10px', backgroundColor: '#f0f0f0', borderRadius: '10px', maxWidth: '70%' },
    welcomeMessage: { alignSelf: 'center', margin: 'auto', padding: '2rem', backgroundColor: '#f5e908', borderRadius: '15px', fontSize: '2.5rem', fontWeight: 'bold', color: '#3409f4' },
    inputArea: { display: 'flex', borderTop: '1px solid #ccc', paddingTop: '10px' },
    inputField: { flexGrow: 1, padding: '10px', marginRight: '10px', borderRadius: '4px', border: '1px solid #ccc', fontSize: '1rem' },
    sendButton: { padding: '10px 20px', backgroundColor: '#007aff', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '1rem' },
    thinkingStatus: { padding: '10px', backgroundColor: '#fffbe0', borderLeft: '3px solid #ffcc00', marginBottom: '10px' },
    toggleSidebarBtn: { position: 'absolute', top: '10px', left: '10px', zIndex: 100, padding: '5px 10px', cursor: 'pointer', border: '1px solid #ccc', borderRadius: '4px', background: 'white' }
  };

  return (
    <div style={styles.container}>
      {/* 侧边栏 */}
      <div style={styles.sidebar}>
        {/* biome-ignore lint/a11y/useButtonType: <explanation> */}
        <button onClick={createNewSession} style={styles.newChatBtn}>
          <span>+</span> 新建对话
        </button>
        <div style={styles.sessionList}>
          {sessions.map(session => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: <explanation>
            <div
              key={session.id}
              onClick={() => switchSession(session.id)}
              style={{
                ...styles.sessionItem,
                ...(session.id === activeSessionId ? styles.activeSession : {})
              }}
            >
              <span style={{flex: 1, overflow: 'hidden', textOverflow: 'ellipsis'}}>
                {session.title || '新对话'}
              </span>
              {/* 删除按钮 */}
              {/* biome-ignore lint/a11y/useButtonType: <explanation> */}
              <button
                onClick={(e) => deleteSession(e, session.id)}
                style={styles.deleteBtn}
                title="删除会话"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 聊天主区域 */}
      <div style={styles.chatArea}>
        {/* 控制侧边栏的按钮 */}
        {/* biome-ignore lint/a11y/useButtonType: <explanation> */}
        <button
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          style={styles.toggleSidebarBtn}
        >
          {isSidebarOpen ? '◀' : '▶'}
        </button>

        <div style={styles.messagesDisplay}>
          {messages.map(msg => (
            <div key={msg.id} style={msg.role === 'user' ? styles.messageUser : (msg.id === 1 ? styles.welcomeMessage : styles.messageModel)}>
              {msg.content}
            </div>
          ))}
        </div>

        {thinkingText && <div style={styles.thinkingStatus}>💡 思考中: {thinkingText}</div>}

        <div style={styles.inputArea}>
          <input
            type="text"
            placeholder="请输入您的问题..."
            value={userInput}
            onChange={e => setUserInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
            style={styles.inputField}
          />
          {/* biome-ignore lint/a11y/useButtonType: <explanation> */}
          <button onClick={isStreaming ? handleStop : handleSendMessage} style={{...styles.sendButton, backgroundColor: isStreaming ? '#ff4d4f' : '#007aff'}}>
            {isStreaming ? '停止' : '发送'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Interface;
