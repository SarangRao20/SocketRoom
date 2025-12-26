import os
import random
import logging 
from datetime import datetime
from typing import Dict 
from flask import Flask, render_template, request, session
from flask_socketio import SocketIO, emit, join_room, leave_room 
from werkzeug.middleware.proxy_fix import ProxyFix


class Config:
    SECRET_KEY = os.environ.get('SECRET_KEY') or 'you-will-never-guess'
    DEBUG = os.environ.get('FLASK_DEBUG', 'False').lower() in ('true', '1', 't')
    CORS_ORIGINS = os.environ.get('CORS_ORIGINS', '*')


    #chat rooms
    CHAT_ROOMS = {
        'general': 'General Chat Room',
        'tech': 'Technology Talk',
        'random': 'Random Discussions'
    }



#logging 
logging.basicConfig(
    level = logging.INFO,
    format='%(asctime)s [%(levelname)s] %(message)s',
)
logger = logging.getLogger(__name__)


app = Flask(__name__, template_folder='templates', static_folder='static')
app.config.from_object(Config)

#Handling reverse proxy setups
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1, x_port=1)

socketio = SocketIO(
    app,
    cors_allowed_origins=app.config["CORS_ORIGINS"],
    logger=True,
    engineio_logger=True
)

#Make a database/dict
active_users: Dict = {}

def generate_guest_username() -> str:
    timestamp = datetime.now().strftime('%H%M%S')
    return f"Guest{timestamp}{random.randint(100,999)}"

#Home route
@app.route('/')
def index():
    if 'username' not in session:
        session['username'] = generate_guest_username()
        logger.info(f"Assigned new guest username: {session['username']}")
    
    return render_template(
        'index.html',
        username = session['username'],
        rooms = app.config["CHAT_ROOMS"]
    )

#make a connection 
@socketio.event
def connect():
    try:
        if 'username' not in session:
            session['username'] = generate_guest_username()

        active_users[request.sid] = {
            'username': session['username'],
            'connected_at': datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        }

        emit('active_users', {
            'users' : [user['username'] for user in active_users.values()]
        }, broadcast=True)

        logger.info(f"User connected: {session['username']} (SID: {request.sid})")

    except Exception as e:
        logger.error(f"Error during connection: {e}")
        return False

#disconnect from session 
@socketio.event
def disconnect():
    try:
        if request.sid in active_users:
            username = active_users[request.sid]['username']
            del active_users[request.sid]

            emit('active_users', {
                'users' : [user['username'] for user in active_users.values()]
            }, broadcast=True)

            logger.info(f"User disconnected: {username} (SID: {request.sid})")

    except Exception as e:
        logger.error(f"Error during disconnection: {e}")
        return False
    
@socketio.on('join')
def on_join(data:dict):
    try:
        username = session['username']
        room = data['room']

        if room not in app.config["CHAT_ROOMS"]:
            logger.warning(f"No Room Available: {room}")
            return
        
        join_room(room)
        active_users[request.sid]['room'] = room

        emit('status', {
            'msg': f"{username} has entered the room.",
            "type": "join",
            "timestamp": datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        }, room=room)
        logger.info(f"{username} joined room: {room}")

    except Exception as e:
        logger.error(f"Error during join: {e}")

@socketio.on('leave')
def on_leave(data:dict):
    try:
        username = session['username']
        room = data['room']
        
        leave_room(room)
        if request.sid in active_users:
            active_users[request.sid].pop('room', None)

        emit('status', {
            'msg': f"{username} has left the room.",
            "type": "leave",
            "timestamp": datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        }, room=room)
        logger.info(f"{username} left room: {room}")

    except Exception as e:
        logger.error(f"Error during leave: {e}")

@socketio.on('message')
def handle_messages(data:dict):
    try:
        username = session['username']
        room = data.get('room',"General")
        message = data.get('msg',"").strip()
        msg_type = data.get('type', 'message')

        if not message:
            return
        
        timestamp = datetime.now().isoformat()

        if msg_type == 'private':
            target_user = data.get('target')
            if not target_user:
                return
        
            # Send to receiver
            target_found = False
            for sid, user_data in active_users.items():
                if user_data['username'] == target_user:
                    emit(
                        'private_message',
                        {
                            'msg': message,
                            'from': username,
                            "to": target_user,
                            "timestamp": timestamp,
                            "direction": "received"
                        },
                        room=sid)
                    target_found = True
                    break
            
            # Send confirmation to sender
            if target_found:
                emit(
                    'private_message',
                    {
                        'msg': message,
                        'from': username,
                        "to": target_user,
                        "timestamp": timestamp,
                        "direction": "sent"
                    },
                    room=request.sid)
                logger.info(f"Private message from {username} to {target_user}: {message}")
            else:
                emit(
                    'error',
                    {'msg': f'User {target_user} not found or offline'},
                    room=request.sid)
                logger.warning(f"Private message failed: {target_user} not found")
            return
        
        else:
            if room not in app.config["CHAT_ROOMS"]:
                logger.warning(f"No Room Available: {room}")
                return
            
            emit(
                'message',
                {
                    'username': username,
                    'msg': message,
                    'room': room,
                    'timestamp': timestamp
                },
                room=room
            )
        logger.info(f"Message from {username} in room {room}: {message}")

    except Exception as e:
        logger.error(f"Error during message handling: {e}")

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    socketio.run(
        app,
        host='0.0.0.0', 
        port=port,
        debug=app.config['DEBUG'],
        use_reloader=app.config['DEBUG']
        )