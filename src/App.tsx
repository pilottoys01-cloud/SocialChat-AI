import React, { useState, useEffect, useRef } from 'react';
import { 
  BrowserRouter as Router, 
  Routes, 
  Route, 
  Navigate, 
  Link, 
  useNavigate, 
  useParams 
} from 'react-router-dom';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signOut, 
  User as FirebaseUser 
} from 'firebase/auth';
import { 
  doc, 
  setDoc, 
  getDoc, 
  onSnapshot, 
  collection, 
  query, 
  where, 
  orderBy, 
  addDoc, 
  serverTimestamp, 
  getDocs,
  limit,
  updateDoc
} from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import { moderateContent } from './services/gemini';
import { 
  LogOut, 
  Search, 
  MessageSquare, 
  User as UserIcon, 
  Image as ImageIcon, 
  Video as VideoIcon, 
  Send, 
  X, 
  Camera, 
  MoreVertical,
  ArrowLeft
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale';
import { motion, AnimatePresence } from 'motion/react';

// --- Types ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  coverURL?: string;
  status: 'online' | 'offline';
  lastSeen: any;
}

interface Message {
  id: string;
  senderId: string;
  senderName: string;
  text?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  timestamp: any;
}

interface Chat {
  id: string;
  participants: string[];
  lastMessage?: string;
  lastTimestamp?: any;
}

// --- Components ---

const Login = () => {
  const handleLogin = async () => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const userPath = `users/${user.uid}`;
      
      let userDoc;
      try {
        userDoc = await getDoc(doc(db, 'users', user.uid));
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, userPath);
      }
      
      if (!userDoc?.exists()) {
        try {
          await setDoc(doc(db, 'users', user.uid), {
            uid: user.uid,
            displayName: user.displayName || 'Anonymous',
            email: user.email || '',
            photoURL: user.photoURL || '',
            coverURL: 'https://picsum.photos/seed/cover/1200/400',
            status: 'online',
            lastSeen: serverTimestamp()
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, userPath);
        }
      } else {
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            status: 'online',
            lastSeen: serverTimestamp()
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, userPath);
        }
      }
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-4">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center"
      >
        <div className="w-20 h-20 bg-blue-600 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-blue-200">
          <MessageSquare className="text-white w-10 h-10" />
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">SocialChat AI</h1>
        <p className="text-gray-500 mb-8">Conéctate con amigos y comparte tu mundo de forma segura.</p>
        <button 
          onClick={handleLogin}
          className="w-full flex items-center justify-center gap-3 bg-white border border-gray-300 text-gray-700 font-semibold py-3 px-4 rounded-xl hover:bg-gray-50 transition-all shadow-sm"
        >
          <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
          Continuar con Google
        </button>
      </motion.div>
    </div>
  );
};

const Navbar = ({ user }: { user: FirebaseUser }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
      if (docSnap.exists()) {
        setProfile({ uid: docSnap.id, ...docSnap.data() } as UserProfile);
      }
    }, (error) => {
      console.error("Navbar profile error:", error);
    });
    return unsub;
  }, [user.uid]);

  const handleLogout = async () => {
    await updateDoc(doc(db, 'users', user.uid), {
      status: 'offline',
      lastSeen: serverTimestamp()
    });
    await signOut(auth);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 px-6 py-3 flex justify-around items-center z-50 md:top-0 md:bottom-auto md:border-t-0 md:border-b md:px-12">
      <Link to="/" className="flex flex-col items-center gap-1 text-gray-400 hover:text-blue-600 transition-colors">
        <MessageSquare className="w-6 h-6" />
        <span className="text-[10px] font-medium md:hidden">Chats</span>
      </Link>
      <Link to="/search" className="flex flex-col items-center gap-1 text-gray-400 hover:text-blue-600 transition-colors">
        <Search className="w-6 h-6" />
        <span className="text-[10px] font-medium md:hidden">Buscar</span>
      </Link>
      <Link to="/profile" className="flex flex-col items-center gap-1 text-gray-400 hover:text-blue-600 transition-colors">
        <div className="w-6 h-6 rounded-full overflow-hidden border-2 border-transparent hover:border-blue-600 transition-all">
          <img src={profile?.photoURL || 'https://via.placeholder.com/150'} alt="Perfil" className="w-full h-full object-cover" />
        </div>
        <span className="text-[10px] font-medium md:hidden">Perfil</span>
      </Link>
      <button onClick={handleLogout} className="flex flex-col items-center gap-1 text-gray-400 hover:text-red-600 transition-colors">
        <LogOut className="w-6 h-6" />
        <span className="text-[10px] font-medium md:hidden">Salir</span>
      </button>
    </nav>
  );
};

const ChatList = ({ user }: { user: FirebaseUser }) => {
  const [chats, setChats] = useState<any[]>([]);
  const [users, setUsers] = useState<Record<string, UserProfile>>({});

  useEffect(() => {
    const q = query(
      collection(db, 'chats'), 
      where('participants', 'array-contains', user.uid),
      orderBy('lastTimestamp', 'desc')
    );
    
    const unsub = onSnapshot(q, async (snapshot) => {
      const chatData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Chat));
      setChats(chatData);

      // Fetch participant profiles
      const participantIds = Array.from(new Set(chatData.flatMap(c => c.participants)));
      const newUsers = { ...users };
      for (const id of participantIds) {
        if (!newUsers[id]) {
          const uDoc = await getDoc(doc(db, 'users', id));
          if (uDoc.exists()) newUsers[id] = { uid: uDoc.id, ...uDoc.data() } as UserProfile;
        }
      }
      setUsers(newUsers);
    });
    return unsub;
  }, [user.uid]);

  return (
    <div className="pb-20 pt-4 px-4 md:pt-20 md:max-w-2xl md:mx-auto">
      <h2 className="text-2xl font-bold mb-6 text-gray-900 px-2">Mensajes</h2>
      <div className="space-y-2">
        {chats.length === 0 && (
          <div className="text-center py-20 text-gray-400">
            <MessageSquare className="w-12 h-12 mx-auto mb-4 opacity-20" />
            <p>No hay conversaciones aún. ¡Empieza una desde el panel de búsqueda!</p>
          </div>
        )}
        {chats.map(chat => {
          const otherId = chat.participants.find((id: string) => id !== user.uid);
          const otherUser = users[otherId];
          return (
            <Link 
              key={chat.id} 
              to={`/chat/${chat.id}`}
              className="flex items-center gap-4 p-4 bg-white rounded-2xl hover:bg-gray-50 transition-all border border-transparent hover:border-gray-100 shadow-sm"
            >
              <div className="relative">
                <img 
                  src={otherUser?.photoURL || 'https://via.placeholder.com/150'} 
                  alt={otherUser?.displayName} 
                  className="w-14 h-14 rounded-2xl object-cover"
                />
                {otherUser?.status === 'online' && (
                  <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-green-500 border-2 border-white rounded-full"></div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-baseline mb-1">
                  <h3 className="font-bold text-gray-900 truncate">{otherUser?.displayName || 'Cargando...'}</h3>
                  <span className="text-xs text-gray-400">
                    {chat.lastTimestamp && formatDistanceToNow(chat.lastTimestamp.toDate(), { addSuffix: true, locale: es })}
                  </span>
                </div>
                <p className="text-sm text-gray-500 truncate">{chat.lastMessage || 'Sin mensajes aún'}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

const ChatRoom = ({ user }: { user: FirebaseUser }) => {
  const { chatId } = useParams();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [otherUser, setOtherUser] = useState<UserProfile | null>(null);
  const [moderationError, setModerationError] = useState<string | null>(null);
  const [isModerating, setIsModerating] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!chatId) return;

    const fetchOtherUser = async () => {
      const chatDoc = await getDoc(doc(db, 'chats', chatId));
      if (chatDoc.exists()) {
        const participants = chatDoc.data().participants;
        const otherId = participants.find((id: string) => id !== user.uid);
        const uDoc = await getDoc(doc(db, 'users', otherId));
        if (uDoc.exists()) setOtherUser({ uid: uDoc.id, ...uDoc.data() } as UserProfile);
      }
    };
    fetchOtherUser();

    const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('timestamp', 'asc'));
    const unsub = onSnapshot(q, (snapshot) => {
      setMessages(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Message)));
    });
    return unsub;
  }, [chatId, user.uid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !chatId) return;

    setIsModerating(true);
    const moderation = await moderateContent(inputText, 'text');
    setIsModerating(false);

    if (!moderation.isAppropriate) {
      setModerationError("No puedes subir cosas inapropiadas para niños más pequeños intente uno que no incluya eso");
      setTimeout(() => setModerationError(null), 5000);
      return;
    }

    const msg = {
      senderId: user.uid,
      senderName: user.displayName || 'Anonymous',
      text: inputText,
      timestamp: serverTimestamp(),
      chatId
    };

    try {
      await addDoc(collection(db, 'chats', chatId, 'messages'), msg);
      await updateDoc(doc(db, 'chats', chatId), {
        lastMessage: inputText,
        lastTimestamp: serverTimestamp()
      });
      setInputText('');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}/messages`);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'image' | 'video') => {
    const file = e.target.files?.[0];
    if (!file || !chatId) return;

    // Check file size (Firestore limit is 1MB per document, Base64 adds overhead)
    // 700KB is a safe limit for Base64 encoded data in a 1MB document
    if (file.size > 700 * 1024) {
      setModerationError("El archivo es demasiado grande. El límite es de 700KB para asegurar que se guarde correctamente.");
      setTimeout(() => setModerationError(null), 5000);
      return;
    }

    // Convert file to base64 for moderation and storage
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const fullBase64 = reader.result as string;
        const base64Data = fullBase64.split(',')[1];
        
        setIsModerating(true);
        const moderation = await moderateContent("", type, base64Data);
        setIsModerating(false);

        if (!moderation.isAppropriate) {
          setModerationError("No puedes subir cosas inapropiadas para niños más pequeños intente uno que no incluya eso");
          setTimeout(() => setModerationError(null), 5000);
          return;
        }

        const msg = {
          senderId: user.uid,
          senderName: user.displayName || 'Anonymous',
          mediaUrl: fullBase64, // Store base64 for persistence
          mediaType: type,
          timestamp: serverTimestamp(),
          chatId
        };

        await addDoc(collection(db, 'chats', chatId, 'messages'), msg);
        await updateDoc(doc(db, 'chats', chatId), {
          lastMessage: `Envió un ${type === 'image' ? 'imagen' : 'video'}`,
          lastTimestamp: serverTimestamp()
        });
      } catch (error) {
        console.error("Error saving message:", error);
        if (error instanceof Error && error.message.includes("permission")) {
          handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}/messages`);
        } else {
          setModerationError("Error al guardar el archivo. Puede que sea demasiado grande (máx 700KB).");
          setTimeout(() => setModerationError(null), 5000);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col h-screen bg-gray-50 md:max-w-4xl md:mx-auto md:border-x md:border-gray-100">
      {/* Header */}
      <div className="bg-white border-b border-gray-100 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-full transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="relative">
          <img src={otherUser?.photoURL || 'https://via.placeholder.com/150'} alt="" className="w-10 h-10 rounded-full object-cover" />
          {otherUser?.status === 'online' && (
            <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full"></div>
          )}
        </div>
        <div className="flex-1">
          <h3 className="font-bold text-gray-900 leading-tight">{otherUser?.displayName}</h3>
          <p className="text-xs text-gray-400">{otherUser?.status === 'online' ? 'En línea' : 'Desconectado'}</p>
        </div>
        <button className="p-2 hover:bg-gray-100 rounded-full transition-colors">
          <MoreVertical className="w-5 h-5 text-gray-400" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.senderId === user.uid ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-2xl p-3 ${
              msg.senderId === user.uid 
                ? 'bg-blue-600 text-white rounded-tr-none' 
                : 'bg-white text-gray-900 rounded-tl-none shadow-sm'
            }`}>
              {msg.text && <p className="text-sm leading-relaxed">{msg.text}</p>}
              {msg.mediaType === 'image' && (
                <img src={msg.mediaUrl} alt="" className="rounded-lg max-w-full h-auto mt-1" />
              )}
              {msg.mediaType === 'video' && (
                <video src={msg.mediaUrl} controls className="rounded-lg max-w-full h-auto mt-1" />
              )}
              <p className={`text-[10px] mt-1 opacity-60 ${msg.senderId === user.uid ? 'text-right' : 'text-left'}`}>
                {msg.timestamp && formatDistanceToNow(msg.timestamp.toDate(), { addSuffix: true, locale: es })}
              </p>
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Moderation Alert */}
      <AnimatePresence>
        {moderationError && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="mx-4 mb-2 p-3 bg-red-50 border border-red-100 rounded-xl flex items-center gap-3 text-red-600 text-sm"
          >
            <X className="w-4 h-4 flex-shrink-0" />
            <p>{moderationError}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input */}
      <div className="bg-white border-t border-gray-100 p-4 pb-20 md:pb-4">
        <form onSubmit={handleSendMessage} className="flex items-center gap-2">
          <div className="flex gap-1">
            <label className="p-2 hover:bg-gray-100 rounded-full cursor-pointer transition-colors">
              <ImageIcon className="w-5 h-5 text-gray-400" />
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'image')} />
            </label>
            <label className="p-2 hover:bg-gray-100 rounded-full cursor-pointer transition-colors">
              <VideoIcon className="w-5 h-5 text-gray-400" />
              <input type="file" accept="video/*" className="hidden" onChange={(e) => handleFileUpload(e, 'video')} />
            </label>
          </div>
          <input 
            type="text" 
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={isModerating ? "Moderando..." : "Escribe un mensaje..."}
            disabled={isModerating}
            className="flex-1 bg-gray-100 rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
          />
          <button 
            type="submit" 
            disabled={!inputText.trim() || isModerating}
            className="bg-blue-600 text-white p-2 rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};

const SearchPanel = ({ user }: { user: FirebaseUser }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [results, setResults] = useState<UserProfile[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    const searchUsers = async () => {
      try {
        if (!searchTerm.trim()) {
          const q = query(collection(db, 'users'), limit(10));
          const snap = await getDocs(q);
          setResults(snap.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile)).filter(u => u.uid !== user.uid));
          return;
        }

        const q = query(
          collection(db, 'users'), 
          where('displayName', '>=', searchTerm),
          where('displayName', '<=', searchTerm + '\uf8ff'),
          limit(20)
        );
        const snap = await getDocs(q);
        setResults(snap.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile)).filter(u => u.uid !== user.uid));
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'users');
      }
    };
    searchUsers();
  }, [searchTerm, user.uid]);

  const startChat = async (otherUser: UserProfile) => {
    if (!otherUser?.uid || !user?.uid) {
      console.error("Invalid user IDs for chat creation");
      return;
    }
    const chatId = [user.uid, otherUser.uid].sort().join('_');
    const chatDoc = await getDoc(doc(db, 'chats', chatId));
    
    if (!chatDoc.exists()) {
      await setDoc(doc(db, 'chats', chatId), {
        participants: [user.uid, otherUser.uid],
        lastTimestamp: serverTimestamp(),
        lastMessage: ""
      });
    }
    navigate(`/chat/${chatId}`);
  };

  return (
    <div className="pb-20 pt-4 px-4 md:pt-20 md:max-w-2xl md:mx-auto">
      <h2 className="text-2xl font-bold mb-6 text-gray-900 px-2">Buscar Personas</h2>
      <div className="relative mb-6">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-5 h-5" />
        <input 
          type="text" 
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Buscar por nombre..."
          className="w-full bg-white border border-gray-100 rounded-2xl pl-12 pr-4 py-4 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
        />
      </div>
      <div className="space-y-2">
        {results.map((u, index) => (
          <div 
            key={u.uid || index} 
            onClick={() => startChat(u)}
            className="flex items-center gap-4 p-4 bg-white rounded-2xl hover:bg-gray-50 transition-all border border-transparent hover:border-gray-100 shadow-sm cursor-pointer"
          >
            <img src={u.photoURL || 'https://via.placeholder.com/150'} alt="" className="w-12 h-12 rounded-full object-cover" />
            <div className="flex-1">
              <h3 className="font-bold text-gray-900">{u.displayName}</h3>
              <p className="text-xs text-gray-400">{u.status === 'online' ? 'En línea' : 'Desconectado'}</p>
            </div>
            <MessageSquare className="w-5 h-5 text-blue-600" />
          </div>
        ))}
      </div>
    </div>
  );
};

const Profile = ({ user }: { user: FirebaseUser }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
      if (docSnap.exists()) {
        const data = { uid: docSnap.id, ...docSnap.data() } as UserProfile;
        setProfile(data);
        setNewName(data.displayName || '');
      }
    }, (error) => {
      console.error("Profile fetch error:", error);
    });
    return unsub;
  }, [user.uid]);

  const updateProfile = async () => {
    if (!newName.trim()) return;
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: newName
    });
    setIsEditing(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, type: 'photoURL' | 'coverURL') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const base64 = reader.result as string;
        await updateDoc(doc(db, 'users', user.uid), {
          [type]: base64
        });
      } catch (error) {
        console.error("Error uploading image:", error);
        alert("Error al subir la imagen. Asegúrate de que no sea demasiado pesada.");
      }
    };
    reader.readAsDataURL(file);
  };

  if (!profile) return null;

  return (
    <div className="pb-20 md:pt-16">
      {/* Cover */}
      <div className="relative h-48 md:h-64 bg-gray-200">
        <img src={profile.coverURL || 'https://picsum.photos/seed/cover/1200/400'} alt="Portada" className="w-full h-full object-cover" />
        <label className="absolute bottom-4 right-4 p-2 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors cursor-pointer">
          <Camera className="w-5 h-5" />
          <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileChange(e, 'coverURL')} />
        </label>
      </div>

      {/* Profile Info */}
      <div className="px-4 -mt-12 relative">
        <div className="relative inline-block">
          <img 
            src={profile.photoURL || 'https://via.placeholder.com/150'} 
            alt="Perfil" 
            className="w-24 h-24 md:w-32 md:h-32 rounded-3xl object-cover border-4 border-white shadow-lg" 
          />
          <label className="absolute bottom-0 right-0 p-2 bg-blue-600 text-white rounded-full border-2 border-white hover:bg-blue-700 transition-colors cursor-pointer">
            <Camera className="w-4 h-4" />
            <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileChange(e, 'photoURL')} />
          </label>
        </div>

        <div className="mt-4 flex justify-between items-start">
          <div>
            {isEditing ? (
              <div className="flex gap-2">
                <input 
                  type="text" 
                  value={newName} 
                  onChange={(e) => setNewName(e.target.value)}
                  className="text-2xl font-bold border-b-2 border-blue-600 focus:outline-none"
                />
                <button onClick={updateProfile} className="bg-blue-600 text-white px-3 py-1 rounded-lg text-sm">Guardar</button>
              </div>
            ) : (
              <h2 className="text-2xl font-bold text-gray-900">{profile.displayName}</h2>
            )}
            <p className="text-gray-500">{profile.email}</p>
          </div>
          {!isEditing && (
            <button 
              onClick={() => setIsEditing(true)}
              className="bg-gray-100 text-gray-700 font-semibold px-4 py-2 rounded-xl hover:bg-gray-200 transition-colors"
            >
              Editar Perfil
            </button>
          )}
        </div>

        <div className="mt-8 grid grid-cols-2 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs text-gray-400 uppercase font-bold mb-1">Estado</p>
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${profile.status === 'online' ? 'bg-green-500' : 'bg-gray-300'}`}></div>
              <span className="font-medium">{profile.status === 'online' ? 'En línea' : 'Desconectado'}</span>
            </div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm">
            <p className="text-xs text-gray-400 uppercase font-bold mb-1">Última vez</p>
            <p className="font-medium">
              {profile.lastSeen ? formatDistanceToNow(profile.lastSeen.toDate(), { addSuffix: true, locale: es }) : 'Recién'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
      
      // Update status when user is active
      if (u) {
        setDoc(doc(db, 'users', u.uid), {
          status: 'online',
          lastSeen: serverTimestamp()
        }, { merge: true }).catch(err => console.error("Error updating status:", err));
      }
    });

    // Handle window close/tab close to set offline
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && auth.currentUser) {
        setDoc(doc(db, 'users', auth.currentUser.uid), {
          status: 'offline',
          lastSeen: serverTimestamp()
        }, { merge: true }).catch(err => console.error("Error setting offline:", err));
      } else if (document.visibilityState === 'visible' && auth.currentUser) {
        setDoc(doc(db, 'users', auth.currentUser.uid), {
          status: 'online',
          lastSeen: serverTimestamp()
        }, { merge: true }).catch(err => console.error("Error setting online:", err));
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      unsub();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <Router>
      <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
        {!user ? (
          <Routes>
            <Route path="*" element={<Login />} />
          </Routes>
        ) : (
          <>
            <Navbar user={user} />
            <main className="max-w-screen-xl mx-auto">
              <Routes>
                <Route path="/" element={<ChatList user={user} />} />
                <Route path="/search" element={<SearchPanel user={user} />} />
                <Route path="/profile" element={<Profile user={user} />} />
                <Route path="/chat/:chatId" element={<ChatRoom user={user} />} />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            </main>
          </>
        )}
      </div>
    </Router>
  );
}
