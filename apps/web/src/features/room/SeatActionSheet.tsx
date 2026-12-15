import Icon, { type IconName } from '../../shared/ui/Icon';
import Sheet from '../../shared/ui/Sheet';
import type { SeatView } from './room-model';

type SeatActionSheetProps = {
  seat: SeatView | null;
  started: boolean;
  isOwner: boolean;
  onClose: () => void;
  onSit: (seatNo: number) => void;
  onStand: (seatNo: number) => void;
  onTakeover: (seatNo: number) => void;
  onFillAi: (seatNo: number) => void;
  onRemoveAi: (seatNo: number) => void;
  onKick: (seatNo: number) => void;
  onTransferOwner: (seatNo: number) => void;
  onInvite: () => void;
};

type ActionItem = {
  key: string;
  icon: IconName;
  label: string;
  desc: string;
  danger?: boolean;
  run: () => void;
};

export default function SeatActionSheet({
  seat,
  started,
  isOwner,
  onClose,
  onSit,
  onStand,
  onTakeover,
  onFillAi,
  onRemoveAi,
  onKick,
  onTransferOwner,
  onInvite,
}: SeatActionSheetProps) {
  if (!seat) {
    return (
      <Sheet open={false} onClose={onClose}>
        {null}
      </Sheet>
    );
  }

  const items: ActionItem[] = [];
  const isMe = seat.isMe;

  if (started) {
    if (!isMe && seat.occupantType === 'ai') {
      if (seat.pendingTakeover) {
        items.push({
          key: 'takeover-pending',
          icon: 'users',
          label: `${seat.pendingTakeover.nickname} 已申请接管`,
          desc: `第 ${seat.pendingTakeover.effectiveRound} 轮生效，可等待或选择其它 AI 座位`,
          run: () => undefined,
        });
      } else {
        items.push({
          key: 'takeover',
          icon: 'users',
          label: '接管该 AI 座位',
          desc: '下一轮生效，保留该座位累计分；掉线仍由 AI 托管',
          run: () => onTakeover(seat.seatNo),
        });
      }
    }
    if (!isMe && seat.occupantType === 'human' && isOwner) {
      items.push({
        key: 'transfer',
        icon: 'users',
        label: '移交房主',
        desc: '把开局/踢人权限交给该玩家',
        run: () => onTransferOwner(seat.seatNo),
      });
      items.push({
        key: 'kick',
        icon: 'close',
        label: '踢出房间',
        desc: '对局中该座位立即转 AI 托管，分数保留',
        danger: true,
        run: () => onKick(seat.seatNo),
      });
    }
    if (isMe) {
      items.push({
        key: 'trustee',
        icon: 'info',
        label: '本局托管说明',
        desc: '掉线超过 30 秒由 AI 接管，回来后可继续出牌',
        run: onInvite,
      });
    }
    items.push({
      key: 'invite',
      icon: 'share',
      label: '邀请好友观战',
      desc: '分享链接直达本房',
      run: onInvite,
    });
  } else if (seat.occupantType === 'empty') {
    items.push({
      key: 'sit',
      icon: 'check',
      label: isMe ? '这就是我的座位' : '坐到这里',
      desc: '入座后可准备；6 座全部就座（可 AI 补位）才能开局',
      run: () => onSit(seat.seatNo),
    });
    if (isOwner) {
      items.push({
        key: 'fill',
        icon: 'plus',
        label: 'AI 补位',
        desc: '用 AI 顶上该座位，可随时移除',
        run: () => onFillAi(seat.seatNo),
      });
    }
    items.push({
      key: 'invite',
      icon: 'share',
      label: '邀请好友',
      desc: '分享链接直达本房',
      run: onInvite,
    });
  } else if (seat.occupantType === 'ai') {
    items.push({
      key: 'replace',
      icon: 'users',
      label: '替换为真人（我）',
      desc: '接管该 AI 座位，累计分继承',
      run: () => onTakeover(seat.seatNo),
    });
    if (isOwner) {
      items.push({
        key: 'remove',
        icon: 'close',
        label: '移除 AI',
        desc: '恢复为空位',
        danger: true,
        run: () => onRemoveAi(seat.seatNo),
      });
    }
    items.push({
      key: 'invite',
      icon: 'share',
      label: '邀请好友',
      desc: '分享链接直达本房',
      run: onInvite,
    });
  } else {
    if (isMe) {
      items.push({
        key: 'stand',
        icon: 'close',
        label: '起座',
        desc: '仅等待态可起座，分数会保留',
        danger: true,
        run: () => onStand(seat.seatNo),
      });
    } else if (isOwner) {
      items.push({
        key: 'transfer',
        icon: 'users',
        label: '移交房主',
        desc: '把开局/踢人权限交给该玩家',
        run: () => onTransferOwner(seat.seatNo),
      });
      items.push({
        key: 'kick',
        icon: 'close',
        label: '请出房间',
        desc: '移出本房，座位恢复为空位',
        danger: true,
        run: () => onKick(seat.seatNo),
      });
    }
    items.push({
      key: 'invite',
      icon: 'share',
      label: '邀请好友',
      desc: '分享链接直达本房',
      run: onInvite,
    });
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${seat.displayNo} 号位 · ${seat.occupantType === 'empty' ? '空位' : seat.nickname}`}
      subtitle={
        started
          ? '对局已开始，座位变更将在下一轮生效'
          : seat.occupantType === 'ai'
            ? 'AI 座位可被真人替换，累计分继承'
            : '入座后可准备；6 座坐满后才能开局'
      }
    >
      <div className="sheet-list">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`sheet-item${item.danger ? ' danger' : ''}`}
            onClick={() => {
              item.run();
              onClose();
            }}
          >
            <span className="si-icon">
              <Icon name={item.icon} />
            </span>
            <span className="si-main">
              <b>{item.label}</b>
              <span>{item.desc}</span>
            </span>
            <span className="si-arrow">›</span>
          </button>
        ))}
      </div>
      <button type="button" className="sheet-cancel" onClick={onClose}>
        取消
      </button>
    </Sheet>
  );
}
