let socket = io();
let currentRoom = 'general';
let currentMode = 'room'; // 'room' or 'dm'
let currentDMUser = null;
let username = document.getElementById('username').textContent;
let roomMessages = {};
let dmMessages = {}; // Store DM conversations by username

// Socket event listeners
socket.on('connect', () => {
	joinRoom('general');
	highlightActiveRoom('general');
});

socket.on('message', (data) => {
	// Only process if in room mode
	if (currentMode === 'room' && data.room === currentRoom) {
		const type = data.username === username ? 'own' : 'other';
		
		// Store in room history
		if (!roomMessages[currentRoom]) {
			roomMessages[currentRoom] = [];
		}
		roomMessages[currentRoom].push({
			sender: data.username,
			message: data.msg,
			type: type
		});
		
		// Display message
		const chat = document.getElementById('chat');
		const messageDiv = document.createElement('div');
		messageDiv.className = `message ${type}`;
		messageDiv.innerHTML = `<strong>${data.username}:</strong> ${data.msg}`;
		chat.appendChild(messageDiv);
		chat.scrollTop = chat.scrollHeight;
	}
});

socket.on('private_message', (data) => {
	const isReceived = data.direction === 'received';
	const otherUser = isReceived ? data.from : data.to;
	
	// Initialize DM conversation if not exists
	if (!dmMessages[otherUser]) {
		dmMessages[otherUser] = [];
	}
	
	// Store message
	dmMessages[otherUser].push({
		sender: isReceived ? otherUser : 'You',
		message: data.msg,
		type: isReceived ? 'other' : 'own',
		timestamp: data.timestamp
	});
	
	// Display message if currently in this DM
	if (currentMode === 'dm' && currentDMUser === otherUser) {
		const chat = document.getElementById('chat');
		const messageDiv = document.createElement('div');
		messageDiv.className = `message ${isReceived ? 'other' : 'own'}`;
		messageDiv.innerHTML = `<strong>${isReceived ? otherUser : 'You'}:</strong> ${data.msg}`;
		
		chat.appendChild(messageDiv);
		chat.scrollTop = chat.scrollHeight;
	}
});

socket.on('status', (data) => {
	// Only show status messages in room mode
	if (currentMode === 'room') {
		// Store in room history
		if (!roomMessages[currentRoom]) {
			roomMessages[currentRoom] = [];
		}
		roomMessages[currentRoom].push({
			sender: 'System',
			message: data.msg,
			type: 'system'
		});
		
		// Display message
		const chat = document.getElementById('chat');
		const messageDiv = document.createElement('div');
		messageDiv.className = 'message system';
		messageDiv.textContent = data.msg;
		chat.appendChild(messageDiv);
		chat.scrollTop = chat.scrollHeight;
	}
});

socket.on('error', (data) => {
	const chat = document.getElementById('chat');
	const messageDiv = document.createElement('div');
	messageDiv.className = 'message system';
	messageDiv.style.background = '#ffebee';
	messageDiv.style.color = '#c62828';
	messageDiv.textContent = `Error: ${data.msg}`;
	
	// Only display, don't store errors
	chat.appendChild(messageDiv);
	chat.scrollTop = chat.scrollHeight;
});

socket.on('active_users', (data) => {
	const userList = document.getElementById('active-users');
	userList.innerHTML = data.users
		.filter(user => user !== username) // Don't show yourself
		.map(
			(user) => `
            <div class="user-item" onclick="openDM('${user}')">
                ${user}
            </div>
        `
		)
		.join('');
});

// Message handling
function sendMessage() {
	const input = document.getElementById('message');
	const message = input.value.trim();

	if (!message) return;

	if (currentMode === 'dm' && currentDMUser) {
		// Send private message to current DM user
		socket.emit('message', {
			msg: message,
			type: 'private',
			target: currentDMUser,
		});
	} else {
		// Send room message
		socket.emit('message', {
			msg: message,
			room: currentRoom,
		});
	}

	input.value = '';
	input.focus();
}

function joinRoom(room) {
	// Leave current room if in room mode
	if (currentMode === 'room') {
		socket.emit('leave', { room: currentRoom });
	}
	
	currentRoom = room;
	currentMode = 'room';
	currentDMUser = null;
	socket.emit('join', { room });

	highlightActiveRoom(room);
	updateChatHeader('#' + room);

	// Clear chat and show room history
	const chat = document.getElementById('chat');
	chat.innerHTML = '';

	if (roomMessages[room]) {
		roomMessages[room].forEach((msg) => {
			const messageDiv = document.createElement('div');
			messageDiv.className = `message ${msg.type}`;
			if (msg.type === 'system') {
				messageDiv.textContent = msg.message;
			} else {
				messageDiv.innerHTML = `<strong>${msg.sender}:</strong> ${msg.message}`;
			}
			chat.appendChild(messageDiv);
		});
	}
	
	chat.scrollTop = chat.scrollHeight;
}

function openDM(user) {
	// Leave current room if in room mode
	if (currentMode === 'room') {
		socket.emit('leave', { room: currentRoom });
	}
	
	currentMode = 'dm';
	currentDMUser = user;
	
	// Remove active states from rooms
	document.querySelectorAll('.room-item').forEach((item) => {
		item.classList.remove('active-room');
	});
	
	// Highlight active DM user
	document.querySelectorAll('.user-item').forEach((item) => {
		item.classList.remove('active-dm');
		if (item.textContent.trim() === user) {
			item.classList.add('active-dm');
		}
	});
	
	updateChatHeader('@' + user);
	
	// Clear chat and show DM history
	const chat = document.getElementById('chat');
	chat.innerHTML = '';
	
	if (dmMessages[user]) {
		dmMessages[user].forEach((msg) => {
			const messageDiv = document.createElement('div');
			messageDiv.className = `message ${msg.type}`;
			messageDiv.innerHTML = `<strong>${msg.sender}:</strong> ${msg.message}`;
			chat.appendChild(messageDiv);
		});
	}
	
	chat.scrollTop = chat.scrollHeight;
}

function updateChatHeader(text) {
	const header = document.getElementById('chat-header');
	header.textContent = text;
}

function insertPrivateMessage(user) {
	openDM(user);
}

function handleKeyPress(event) {
	if (event.key === 'Enter' && !event.shiftKey) {
		event.preventDefault();
		sendMessage();
	}
}

// Request notification permission if available
if ('Notification' in window) {
	Notification.requestPermission();
}

// Highlight the active room
function highlightActiveRoom(room) {
	document.querySelectorAll('.room-item').forEach((item) => {
		item.classList.remove('active-room');
		const roomId = item.getAttribute('onclick').match(/'([^']+)'/)[1];
		if (roomId === room) {
			item.classList.add('active-room');
		}
	});
}