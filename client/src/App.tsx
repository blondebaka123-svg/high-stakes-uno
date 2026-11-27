import React, { useState, useEffect } from 'react';
import { io } from 'socket.io-client';

// Připojení na lokální server nebo na produkční URL z proměnné prostředí
const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';
const socket = io(SERVER_URL);

export default function App() {
  const [name, setName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [isInRoom, setIsInRoom] = useState(false);
  const [gameState, setGameState] = useState<any>(null);
  const [ante, setAnte] = useState(50);

  useEffect(() => {
    socket.on('room_joined', (room) => {
      setGameState(room);
      setIsInRoom(true);
    });

    socket.on('game_state_updated', (room) => {
      setGameState(room);
    });

    socket.on('error_message', (msg) => {
      alert(msg);
    });

    return () => {
      socket.off('room_joined');
      socket.off('game_state_updated');
      socket.off('error_message');
    };
  }, []);

  const createRoom = () => {
    if (!name) return alert zadek('Zadej své jméno!');
    socket.emit('create_room', { playerName: name, ante });
  };

  const joinRoom = () => {
    if (!name || !roomCode) return alert('Zadej jméno a kód místnosti!');
    socket.emit('join_room', { playerName: name, roomId: roomCode });
  };

  if (!isInRoom) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-slate-900 text-white">
        <div className="bg-slate-800 p-8 rounded-2xl shadow-2xl border border-slate-700 w-96 flex flex-col gap-4">
          <h1 className="text-2xl font-bold text-center text-emerald-400">High Stakes UNO</h1>
          
          <input
            type="text"
            placeholder="Tvoje přezdívka"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="p-3 bg-slate-900 border border-slate-700 rounded-lg text-white outline-none focus:border-emerald-500"
          />

          <button
            onClick={createPlanOrRoom} // případně vytvoření
            onClick={createRoom}
            className="p-3 bg-emerald-600 hover:bg-emerald-500 rounded-lg font-bold transition cursor-pointer"
          >
            Vytvořit novou místnost
          </button>

          <div className="flex gap-2 mt-4">
            <input
              type="text"
              placeholder="Kód místnosti"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              className="p-3 bg-slate-900 border border-slate-700 rounded-lg text-white outline-none flex-1 uppercase"
            />
            <button
              onClick={joinRoom}
              className="p-3 bg-blue-600 hover:bg-blue-500 rounded-lg font-bold transition cursor-pointer px-6"
            >
              Připojit
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Herní rozhraní (pokud už hra běží nebo je v lobby)
  const isHost = gameState?.hostId === socket.id;
  const currentPlayer = gameState?.players.find((p: any) => p.id === socket.id);

  return (
    <div className="flex flex-col h-screen bg-slate-900 text-white p-6 justify-between">
      <div className="flex justify-between items-center bg-slate-800 p-4 rounded-xl border border-slate-700">
        <div>
          <h2 className="text-xl font-bold text-emerald-400">Místnost: {gameState.roomId}</h2>
          <p className="text-sm text-slate-400">Pot: <span className="text-yellow-400 font-bold">${gameState.pot || 0}</span></p>
        </div>
        <div>
          <p className="text-sm">Žetony: <span className="text-emerald-400 font-bold">${currentPlayer?.chips}</span></p>
        </div>
      </div>

      {/* LOBBY FÁZE */}
      {gameState.phase === 'LOBBY' && (
        <div className="flex flex-col items-center justify-center my-auto gap-4">
          <h3 className="text-xl font-semibold">Hráči v lobby:</h3>
          <ul className="bg-slate-800 p-4 rounded-xl w-64 border border-slate-700">
            {gameState.players.map((p: any) => (
              <li key={p.id} className="py-1 border-b border-slate-700 flex justify-between">
                <span>{p.name}</span>
                <span className="text-emerald-400">${p.chips}</span>
              </li>
            ))}
          </ul>
          {isHost && (
            <button
              onClick={() => socket.emit('start_game', { roomId: gameState.roomId })}
              className="mt-4 px-6 py-3 bg-emerald-600 hover:bg-emerald-500 rounded-xl font-bold cursor-pointer"
            >
              Spustit hru
            </button>
          )}
        </div>
      )}

      {/* AKTIVNÍ HRACÍ FÁZE */}
      {gameState.phase === 'PLAYING' && (
        <div className="flex flex-col items-center justify-center my-auto gap-8">
          <div className="bg-slate-800 p-6 rounded-2xl border-2 border-dashed border-slate-600 text-center">
            <p className="text-xs text-slate-400 mb-2">Vrchní karta</p>
            <div className="w-24 h-36 bg-red-600 rounded-xl flex flex-col justify-between p-3 font-bold text-xl shadow-2xl">
              <span>{gameState.discardPile[gameState.discardPile.length - 1]?.value}</span>
              <span className="self-center text-2xl">♠</span>
              <span className="self-end">{gameState.discardPile[gameState.discardPile.length - 1]?.value}</span>
            </div>
          </div>

          {/* Ruce hráče */}
          <div className="flex gap-2 overflow-x-auto p-2 bg-slate-800 rounded-xl w-full max-w-2xl">
            {currentPlayer?.hand.map((card: any) => (
              <button
                key={card.id}
                onClick={() => socket.emit('play_card', { roomId: gameState.roomId, playerId: socket.id, cardId: card.id })}
                className="w-16 h-28 bg-blue-600 hover:bg-blue-500 rounded-lg flex flex-col justify-between p-2 font-bold cursor-pointer transition transform hover:-translate-y-2"
              >
                <span>{card.value}</span>
                <span className="text-xs">{card.points}b</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}