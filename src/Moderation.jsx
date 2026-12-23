import { useState } from 'react';
import { ChevronDown, Mic, MicOff, ShieldCheck, UserMinus } from 'lucide-react';

export function ClaimRole({ room, socket }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function claim(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await socket
        .timeout(5000)
        .emitWithAck(room ? 'chair:claim' : 'moderator:claim', { roomId: room?.id, pin });
      if (result.error) setError(result.error);
    } catch {
      setError('Could not reach the hall. Please try again.');
    } finally {
      setBusy(false);
      setPin('');
    }
  }

  return (
    <form className="chair-claim" onSubmit={claim}>
      <label htmlFor="role-pin">
        Enter the six-digit PIN for {room ? 'this room' : 'the hall moderator'}.
      </label>
      <input
        id="role-pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        required
        pattern="[0-9]{6}"
        maxLength={6}
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
      />
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      <button className="primary-button" disabled={busy || pin.length !== 6}>
        <ShieldCheck size={17} /> {room ? 'Claim Chairperson' : 'Claim Moderator'}
      </button>
    </form>
  );
}

export function RoleBadge({ member }) {
  if (!member.moderator && !member.chairperson) return null;
  return <span className="chair-badge">{member.moderator ? 'Moderator' : 'Chairperson'}</span>;
}

function micStatus(member) {
  if (member.forceMuted) return 'Force muted';
  if (!member.voice) return 'Off audio';
  return member.muted ? 'Muted' : 'Mic on';
}

function ParticipantList({ room, here, moderator, socket }) {
  const [selected, setSelected] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const chair = room.members.find((member) => member.chairperson);

  async function send(member, action, message) {
    const event =
      action === 'grant'
        ? 'moderator:grant'
        : action === 'remove'
          ? 'moderator:kick'
          : 'chair:moderate';
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await socket.timeout(5000).emitWithAck(event, {
        roomId: room.id,
        targetId: member.id,
        action,
        previousChairId: confirm?.previous?.id,
      });
      if (result.error) setError(result.error);
      else setNotice(message);
    } catch {
      setError('Could not reach the hall. Please try again.');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <>
      {room.members.map((member) => {
        const self = member.id === socket.id;
        const selectable = !member.moderator && !self;
        const expanded = selectable && selected === member.id;
        const Icon = member.muted ? MicOff : Mic;
        const grant = () => send(member, 'grant', member.name + ' is now Chairperson.');
        return (
          <div key={member.id} className="chair-member">
            <button
              className="chair-select"
              disabled={busy || !selectable}
              aria-expanded={selectable ? expanded : undefined}
              onClick={() => {
                setSelected(expanded ? null : member.id);
                setConfirm(null);
                setError('');
                setNotice('');
              }}
            >
              <span className="member-avatar" style={{ background: room.color }}>
                {member.name.slice(0, 1).toUpperCase()}
              </span>
              <strong>
                {member.name}
                {self && ' (you)'}
              </strong>
              <RoleBadge member={member} />
              {!room.zoomId && !self && (
                <span className="mic-status">
                  {member.voice && <Icon size={14} />} {micStatus(member)}
                </span>
              )}
              {selectable && <ChevronDown size={16} />}
            </button>
            {expanded && (
              <div className="chair-options">
                {confirm ? (
                  <>
                    <p>
                      {confirm.action === 'grant'
                        ? 'Replace ' +
                          confirm.previous.name +
                          ' with ' +
                          member.name +
                          ' as Chairperson?'
                        : confirm.action === 'remove'
                          ? 'Disconnect ' + member.name + ' from the entire hall?'
                          : 'Send ' + member.name + ' back to the atrium?'}
                    </p>
                    <button disabled={busy} onClick={() => setConfirm(null)}>
                      Cancel
                    </button>
                    {confirm.action === 'grant' ? (
                      <button disabled={busy} onClick={grant}>
                        Confirm transfer
                      </button>
                    ) : (
                      <button
                        className="kick"
                        disabled={busy}
                        onClick={() =>
                          send(
                            member,
                            confirm.action,
                            member.name +
                              (confirm.action === 'remove'
                                ? ' left the hall.'
                                : ' returned to the atrium.'),
                          )
                        }
                      >
                        {confirm.action === 'remove' ? 'Confirm removal' : 'Confirm kick'}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {!here && <p>Go to this space for local controls.</p>}
                    {here &&
                      member.voice &&
                      (member.mutedByModerator && !moderator ? (
                        <p>Only the moderator can release this mute.</p>
                      ) : (
                        <>
                          {member.forceMuted && (
                            <p>Asking to unmute lets them turn their microphone on again.</p>
                          )}
                          <button
                            disabled={busy}
                            onClick={() =>
                              send(
                                member,
                                member.muted ? 'ask-unmute' : 'ask-mute',
                                'Request sent to ' + member.name + '.',
                              )
                            }
                          >
                            {member.muted ? <Mic size={15} /> : <MicOff size={15} />}
                            {member.muted ? 'Ask to unmute' : 'Ask to mute'}
                          </button>
                          {!member.forceMuted && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                send(member, 'force-mute', member.name + ' is now muted.')
                              }
                            >
                              <MicOff size={15} /> Force mute
                            </button>
                          )}
                        </>
                      ))}
                    {here && room.id && moderator && !member.chairperson && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          chair ? setConfirm({ action: 'grant', previous: chair }) : grant()
                        }
                      >
                        <ShieldCheck size={15} /> Grant Chairperson
                      </button>
                    )}
                    {here && room.id && (
                      <button
                        disabled={busy}
                        className="kick"
                        onClick={() => setConfirm({ action: 'kick' })}
                      >
                        <UserMinus size={15} /> Kick out
                      </button>
                    )}
                    {moderator && (
                      <button
                        disabled={busy}
                        className="kick"
                        onClick={() => setConfirm({ action: 'remove' })}
                      >
                        <UserMinus size={15} /> Remove from hall
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="inline-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </>
  );
}

export function RoomControls({ room, moderator, socket }) {
  return (
    <div className="chair-tools">
      <p>
        {room.zoomId
          ? 'Zoom hosts manage Zoom audio and attendance separately.'
          : 'Select a person to manage their microphone or remove them from the room.'}
      </p>
      <ParticipantList room={room} here moderator={moderator} socket={socket} />
    </div>
  );
}

export function ModeratorRoster({ meetings, guests, roomId, socket, onVisit }) {
  const hallway = {
    id: null,
    name: 'Hallway',
    color: '#607d69',
    members: guests.filter((g) => !g.roomId),
  };
  const spaces = [hallway, ...meetings];
  const current = spaces.find((space) => space.id === roomId);
  return (
    <div className="chair-tools hall-roster">
      <p>Manage microphones where you are. Enter a meeting room to grant Chairperson.</p>
      {[current, ...spaces.filter((space) => space !== current)].map((space) => (
        <section key={space.id ?? 'hallway'} aria-label={space.name}>
          <div className="roster-heading">
            <h3>
              {space.name} <span>{space.members.length}</span>
            </h3>
            {space === current ? (
              <span>You’re here</span>
            ) : (
              <button
                className="text-button"
                onClick={() => onVisit(space)}
                aria-label={'Go to ' + space.name}
              >
                {space.id ? 'Enter room' : 'Back to atrium'}
              </button>
            )}
          </div>
          <ParticipantList room={space} here={space === current} moderator socket={socket} />
        </section>
      ))}
    </div>
  );
}
