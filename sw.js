// Service Worker for background audio and notifications
const CACHE_NAME = 'study-timer-v1';
const AUDIO_DATA_URI = 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT';

// Install event
self.addEventListener('install', event => {
    console.log('Service Worker installing...');
    self.skipWaiting();
});

// Activate event
self.addEventListener('activate', event => {
    console.log('Service Worker activating...');
    event.waitUntil(self.clients.claim());
});

// Message event for communication with main thread
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'PLAY_STUDY_COMPLETE_SOUND') {
        playStudyCompleteSound();
    }
});

// Function to play study complete sound
function playStudyCompleteSound() {
    console.log('Service Worker: Playing study complete sound');
    
    // Method 1: Show notification with sound
    showNotificationWithSound();
    
    // Method 2: Try to communicate back to all clients
    self.clients.matchAll().then(clients => {
        clients.forEach(client => {
            client.postMessage({
                type: 'FORCE_AUDIO_PLAY',
                timestamp: Date.now()
            });
        });
    });
    
    // Method 3: Play audio directly in service worker
    playAudio('study-complete');
}

// 播放音效函数
function playAudio(audioType) {
    console.log('Service Worker: 尝试播放音效', audioType);
    
    // 多重音频播放策略
    playAudioWithMultipleStrategies(audioType);
}

// 多重音频播放策略
function playAudioWithMultipleStrategies(audioType) {
    // 策略1: Web Audio API
    try {
        playWithWebAudio(audioType);
    } catch (e) {
        console.log('Web Audio API 失败:', e);
    }
    
    // 策略2: 强制音频播放（延迟执行以避免冲突）
    setTimeout(() => {
        try {
            playWithForceAudio(audioType);
        } catch (e) {
            console.log('强制音频播放失败:', e);
        }
    }, 100);
    
    // 策略3: 系统通知音效（再次延迟）
    setTimeout(() => {
        try {
            playSystemNotificationSound(audioType);
        } catch (e) {
            console.log('系统通知音效失败:', e);
        }
    }, 300);
}

// Web Audio API 播放
function playWithWebAudio(audioType) {
    const audioContext = new (self.AudioContext || self.webkitAudioContext)();
    
    // 恢复音频上下文（如果被暂停）
    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
    
    const frequencies = {
        'study-complete': [800, 1000, 1200],
        'break-complete': [600, 800, 600],
        'notification': [1000, 800, 1000]
    };
    
    const freqs = frequencies[audioType] || frequencies['notification'];
    
    freqs.forEach((freq, index) => {
        setTimeout(() => {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            oscillator.frequency.setValueAtTime(freq, audioContext.currentTime);
            oscillator.type = 'sine';
            
            // 增加音量以穿透视频音频
            gainNode.gain.setValueAtTime(0.8, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.5);
        }, index * 300);
    });
}

// 强制音频播放
function playWithForceAudio(audioType) {
    // 创建音频元素
    const audio = new Audio();
    
    // 生成音频数据URL
    const audioData = generateAudioDataURL(audioType);
    audio.src = audioData;
    
    // 设置音频属性
    audio.volume = 1.0;
    audio.preload = 'auto';
    
    // 强制播放
    const playPromise = audio.play();
    if (playPromise !== undefined) {
        playPromise.catch(error => {
            console.log('强制音频播放被阻止:', error);
        });
    }
}

// 生成音频数据URL
function generateAudioDataURL(audioType) {
    const sampleRate = 44100;
    const duration = 1.0;
    const samples = sampleRate * duration;
    const buffer = new ArrayBuffer(44 + samples * 2);
    const view = new DataView(buffer);
    
    // WAV 文件头
    const writeString = (offset, string) => {
        for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
        }
    };
    
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + samples * 2, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, samples * 2, true);
    
    // 生成音频数据
    const frequencies = {
        'study-complete': 1000,
        'break-complete': 800,
        'notification': 900
    };
    
    const freq = frequencies[audioType] || frequencies['notification'];
    
    for (let i = 0; i < samples; i++) {
        const sample = Math.sin(2 * Math.PI * freq * i / sampleRate) * 0.8;
        view.setInt16(44 + i * 2, sample * 32767, true);
    }
    
    const blob = new Blob([buffer], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
}

// 系统通知音效
function playSystemNotificationSound(audioType) {
    // 尝试使用 Notification API 播放系统音效
    if ('Notification' in self && Notification.permission === 'granted') {
        const notification = new Notification('计时提醒', {
            body: '学习时间到了！',
            icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="%234CAF50"/><path d="M9 12l2 2 4-4" stroke="white" stroke-width="2" fill="none"/></svg>',
            silent: false, // 确保播放系统音效
            requireInteraction: true
        });
        
        // 自动关闭通知
        setTimeout(() => {
            notification.close();
        }, 3000);
    }
}

// Show notification with enhanced features
function showNotificationWithSound() {
    const options = {
        body: '🎉 Congratulations! Your study session is complete!',
        icon: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMzIiIGN5PSIzMiIgcj0iMzIiIGZpbGw9IiM0Q0FGNTASCZ8L2NpcmNsZT4KPHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTkgMTJMMTMgMTZMMjIgNyIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPC9zdmc+Cjwvc3ZnPgo=',
        badge: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGNpcmNsZSBjeD0iMzIiIGN5PSIzMiIgcj0iMzAiIGZpbGw9IiM0Q0FGNTASCZ8L2NpcmNsZT4KPHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTkgMTJMMTMgMTZMMjIgNyIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPC9zdmc+Cjwvc3ZnPgo=',
        vibrate: [200, 100, 200, 100, 200, 100, 200],
        requireInteraction: true,
        silent: false,
        tag: 'study-complete-sw',
        renotify: true,
        actions: [
            {
                action: 'view',
                title: 'View Results',
                icon: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHBhdGggZD0iTTEgMTJzNC05IDExLTkgMTEgOSAxMSA5LTQgOS0xMSA5LTExLTktMTEtOXoiIHN0cm9rZT0iIzAwMCIgc3Ryb2tlLXdpZHRoPSIyIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz4KPGNpcmNsZSBjeD0iMTIiIGN5PSIxMiIgcj0iMyIgc3Ryb2tlPSIjMDAwIiBzdHJva2Utd2lkdGg9IjIiLz4KPC9zdmc+Cg=='
            },
            {
                action: 'dismiss',
                title: 'Dismiss',
                icon: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGxpbmUgeDE9IjE4IiB5MT0iNiIgeDI9IjYiIHkyPSIxOCIgc3Ryb2tlPSIjMDAwIiBzdHJva2Utd2lkdGg9IjIiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIvPgo8bGluZSB4MT0iNiIgeTE9IjYiIHgyPSIxOCIgeTI9IjE4IiBzdHJva2U9IiMwMDAiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+Cjwvc3ZnPgo='
            }
        ]
    };
    
    self.registration.showNotification('🔔 Study Complete!', options);
}

// Handle notification click
self.addEventListener('notificationclick', event => {
    event.notification.close();
    
    if (event.action === 'view') {
        // Focus or open the main window
        event.waitUntil(
            self.clients.matchAll().then(clients => {
                if (clients.length > 0) {
                    return clients[0].focus();
                } else {
                    return self.clients.openWindow('/');
                }
            })
        );
    }
});

// Background sync for persistent notifications
self.addEventListener('sync', event => {
    if (event.tag === 'study-complete-reminder') {
        event.waitUntil(showNotificationWithSound());
    }
});

// Periodic background sync (if supported)
self.addEventListener('periodicsync', event => {
    if (event.tag === 'study-reminder') {
        event.waitUntil(checkStudyStatus());
    }
});

function checkStudyStatus() {
    // This would check if a study session should be reminded
    // For now, we'll just ensure the service worker stays active
    console.log('Service Worker: Checking study status');
}