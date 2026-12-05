import React from 'react';
import {
  Archive,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  Flag,
  Forward,
  GitBranch,
  MessageSquareText,
  PlayCircle,
  Split,
  UserCheck,
} from 'lucide-react';
import type { VisualWorkflowNode, VisualWorkflowNodeType } from '../../types/dms';
import { getNodeDimensions } from '../../lib/workflowDesigner';

export const WorkflowNodeIcon: React.FC<{
  type: VisualWorkflowNodeType;
  className?: string;
}> = ({ type, className = 'w-4 h-4' }) => {
  switch (type) {
    case 'start':
      return <PlayCircle className={className} />;
    case 'end':
      return <Flag className={className} />;
    case 'record_room':
      return <Archive className={className} />;
    case 'management_routing':
      return <Crown className={className} />;
    case 'user_assignment':
      return <UserCheck className={className} />;
    case 'department_assignment':
      return <Building2 className={className} />;
    case 'forward_transfer':
      return <Forward className={className} />;
    case 'approval':
      return <CheckCircle2 className={className} />;
    case 'review_comment':
      return <MessageSquareText className={className} />;
    case 'decision':
      return <GitBranch className={className} />;
    case 'parallel':
      return <Split className={className} />;
    case 'notification':
      return <Bell className={className} />;
    case 'sla_timer':
      return <Clock className={className} />;
    default:
      return <UserCheck className={className} />;
  }
};

export interface ComputedEdgeGeometry {
  d: string;
  midX: number;
  midY: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
}

/**
 * Computes a clean cubic Bezier connector between two workflow nodes,
 * gracefully routing backward loops (e.g. Rejection -> Revise) below both nodes
 * and downward row transitions via bottom/top ports.
 */
export function computeEdgePath(
  source: VisualWorkflowNode,
  target: VisualWorkflowNode,
  isBackwardOverride = false
): ComputedEdgeGeometry {
  const sDim = getNodeDimensions(source);
  const tDim = getNodeDimensions(target);

  const sCenterX = source.x + sDim.width / 2;
  const sCenterY = source.y + sDim.height / 2;
  const tCenterX = target.x + tDim.width / 2;
  const tCenterY = target.y + tDim.height / 2;

  const dx = tCenterX - sCenterX;
  const dy = tCenterY - sCenterY;

  // Backward loop on roughly the same row (e.g., Approval Rejected -> Dept Processing)
  if (dx < -40 && Math.abs(dy) < 150) {
    const sx = source.x + sDim.width / 2;
    const sy = source.y + sDim.height;
    const tx = target.x + tDim.width / 2;
    const ty = target.y + tDim.height;
    const drop = Math.max(66, Math.min(110, Math.abs(dx) * 0.16));
    const cy = Math.max(sy, ty) + drop;
    const d = `M ${sx} ${sy} C ${sx} ${cy}, ${tx} ${cy}, ${tx} ${ty}`;
    return { d, midX: (sx + tx) / 2, midY: cy - 16, sx, sy, tx, ty };
  }

  // Large downward jump to an earlier column (e.g., Row 1 -> Row 2)
  if (dy > 140 && dx < 60) {
    const sx = source.x + sDim.width / 2;
    const sy = source.y + sDim.height;
    const tx = target.x + tDim.width / 2;
    const ty = target.y;
    const midY = (sy + ty) / 2;
    const d = `M ${sx} ${sy} C ${sx} ${midY}, ${tx} ${midY}, ${tx} ${ty}`;
    return { d, midX: (sx + tx) / 2, midY, sx, sy, tx, ty };
  }

  // Standard left-to-right horizontal connection
  const sx = isBackwardOverride ? source.x : source.x + sDim.width;
  const sy = source.y + sDim.height / 2;
  const tx = isBackwardOverride ? target.x + tDim.width : target.x;
  const ty = target.y + tDim.height / 2;
  const curve = Math.max(48, Math.min(140, Math.abs(tx - sx) * 0.45));
  const c1x = isBackwardOverride ? sx - curve : sx + curve;
  const c2x = isBackwardOverride ? tx + curve : tx - curve;
  const d = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`;
  // Approximate midpoint of cubic Bezier at t=0.5
  const midX = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
  const midY = 0.125 * sy + 0.375 * sy + 0.375 * ty + 0.125 * ty;
  return { d, midX, midY, sx, sy, tx, ty };
}
