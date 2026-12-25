import { Logger } from "@nestjs/common";
import { ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength } from "class-validator";
import { Server, Socket } from "socket.io";
import { ChatMode, MatchService, PublicProfile } from "./match.service";
import { Report } from "../entities/report.entity";
import { Session } from "../entities/session.entity";

class MatchDto {
  @IsIn(["text", "video"]) mode: ChatMode = "text";
  @IsOptional() @IsString() @MaxLength(120) email?: string;
  @IsOptional() @IsObject() profile: PublicProfile = { name: "Stranger", country: "", interests: [] };
  @IsOptional() @IsArray() @IsString({ each: true }) interests: string[] = [];
}
class MessageDto { @IsString() roomId: string; @IsString() @MaxLength(500) text: string; }
class SignalDto { @IsString() roomId: string; @IsString() type: string; data: unknown; }
class ReportDto { @IsString() roomId: string; @IsString() @MaxLength(120) reason: string; }
type ReportRecord = { roomId: string; reporterSocketId: string; reportedSocketId: string; reason: string; createdAt: string };

@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(ChatGateway.name);
  private readonly reports: ReportRecord[] = [];
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  constructor(
    private readonly matches: MatchService,
    @InjectRepository(Report) private readonly reportRepo: Repository<Report>,
    @InjectRepository(Session) private readonly sessionRepo: Repository<Session>,
  ) {}

  private scheduleOnlineBroadcast() {
    if (this.broadcastTimer) return;
    this.broadcastTimer = setTimeout(() => {
      this.broadcastTimer = null;
      this.server?.emit("online-count", { online: this.matches.getOnlineCount() });
    }, 1000);
  }

  handleConnection(client: Socket) {
    const online = this.matches.markOnline(client.id);
    this.logger.log(`Connected ${client.id} (online: ${online})`);
    client.emit("online-count", { online });
    this.scheduleOnlineBroadcast();
  }

  handleDisconnect(client: Socket) {
    this.matches.markOffline(client.id);
    this.leave(client);
    this.scheduleOnlineBroadcast();
  }

  @SubscribeMessage("find-match")
  async find(@ConnectedSocket() client: Socket, @MessageBody() body: MatchDto): Promise<{ queued: true } | { error: "already-connected" } | void> {
    const cleanEmail = this.matches.normalizeEmail(body?.email);
    if (cleanEmail) {
      const existingSocketId = this.matches.getSocketByEmail(cleanEmail);
      if (existingSocketId && existingSocketId !== client.id) {
        const existingSocket = this.server.sockets.sockets.get(existingSocketId);
        if (existingSocket && existingSocket.connected) {
          this.logger.warn(`Blocked duplicate chat session for ${cleanEmail} (active: ${existingSocketId}, attempted: ${client.id})`);
          client.emit("session-conflict", {
            message: "This email is already connected on another device. Please leave or close that chat first.",
          });
          return { error: "already-connected" };
        }
        // Clean up stale socket reference if it is no longer connected
        this.matches.unregisterSocket(existingSocketId);
        this.matches.remove(existingSocketId);
      }
      this.matches.registerEmail(client.id, cleanEmail);
    }

    await this.leave(client);
    const profile = { ...(body?.profile ?? {}), interests: body?.interests ?? body?.profile?.interests ?? [] } as PublicProfile;
    const match = this.matches.enqueue(client.id, body?.mode ?? "text", profile, cleanEmail);
    if (!match) return { queued: true };
    const partner = this.server.sockets.sockets.get(match.partnerId);
    if (!partner) { this.matches.remove(client.id); return this.find(client, body); }
    await Promise.all([client.join(match.roomId), partner.join(match.roomId)]);
    this.sessionRepo.save({
      roomId: match.roomId,
      mode: body?.mode ?? "text",
      sharedInterests: match.sharedInterests,
      startedAt: new Date(),
    }).catch((err) => this.logger.warn(`Failed to persist session: ${err.message}`));

    client.emit("matched", { roomId: match.roomId, peerId: partner.id, initiator: true, sharedInterests: match.sharedInterests, partner: match.partnerProfile });
    partner.emit("matched", { roomId: match.roomId, peerId: client.id, initiator: false, sharedInterests: match.sharedInterests, partner: match.requesterProfile });
  }

  @SubscribeMessage("signal")
  signal(@ConnectedSocket() client: Socket, @MessageBody() body: SignalDto) {
    if (!this.matches.isInRoom(client.id, body.roomId) || !client.rooms.has(body.roomId) || !["offer", "answer", "ice-candidate"].includes(body.type)) return;
    client.to(body.roomId).emit("signal", { roomId: body.roomId, type: body.type, data: body.data });
  }

  @SubscribeMessage("chat-message")
  message(@ConnectedSocket() client: Socket, @MessageBody() body: MessageDto) {
    if (!this.matches.isInRoom(client.id, body.roomId) || !client.rooms.has(body.roomId)) return;
    const text = body.text.trim();
    if (text) client.to(body.roomId).emit("chat-message", { text, sentAt: new Date().toISOString() });
  }

  @SubscribeMessage("next-match")
  async leaveChat(@ConnectedSocket() client: Socket) {
    await this.leave(client);
  }

  @SubscribeMessage("leave-chat")
  async explicitLeave(@ConnectedSocket() client: Socket) {
    this.matches.unregisterSocket(client.id);
    await this.leave(client);
  }

  @SubscribeMessage("report-user")
  report(@ConnectedSocket() client: Socket, @MessageBody() body: ReportDto) {
    if (!body.roomId || !this.matches.isInRoom(client.id, body.roomId) || !client.rooms.has(body.roomId)) return;
    const reportedSocketId = this.matches.blockCurrentPartner(client.id);
    if (!reportedSocketId) return;
    this.reports.push({ roomId: body.roomId, reporterSocketId: client.id, reportedSocketId, reason: body.reason?.trim() || "unspecified", createdAt: new Date().toISOString() });
    if (this.reports.length > 1000) this.reports.shift();
    this.reportRepo.save({
      roomId: body.roomId,
      reporterSocketId: client.id,
      reportedSocketId,
      reason: body.reason?.trim() || "unspecified",
    }).catch((err) => this.logger.warn(`Failed to persist report: ${err.message}`));
    client.emit("report-received");
  }

  private async leave(client: Socket) {
    const match = this.matches.remove(client.id);
    if (match) {
      this.server.to(match.partnerId).emit("partner-left");
      this.sessionRepo.update({ roomId: match.roomId }, { endedAt: new Date() })
        .catch((err) => this.logger.warn(`Failed to update session: ${err.message}`));
    }
    const rooms = [...client.rooms].filter((room) => room !== client.id);
    for (const roomId of rooms) await client.leave(roomId);
  }
}

