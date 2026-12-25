import { Controller, Get } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHmac, randomUUID } from "crypto";

type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

@Controller("rtc")
export class RtcController {
  constructor(private readonly config: ConfigService) {}

  @Get("ice-servers")
  getIceServers() {
    const stunUrl = this.config.get<string>("STUN_URL", "stun:stun.l.google.com:19302");
    const iceServers: IceServer[] = [{ urls: stunUrl }];
    const turnEnabled = this.config.get<string>("TURN_ENABLED", "false").toLowerCase() === "true";
    const turnHost = this.config.get<string>("TURN_HOST", "").trim();
    const turnSecret = this.config.get<string>("TURN_SECRET", "").trim();

    if (!turnEnabled || !turnHost || !turnSecret) {
      return { iceServers };
    }

    const ttl = Math.min(Math.max(Number(this.config.get<string>("TURN_TTL_SECONDS", "3600")) || 3600, 300), 86400);
    const expiry = Math.floor(Date.now() / 1000) + ttl;
    const username = `${expiry}:${randomUUID()}`;
    const credential = createHmac("sha1", turnSecret).update(username).digest("base64");
    const port = this.config.get<string>("TURN_PORT", "3478");
    const tlsPort = this.config.get<string>("TURN_TLS_PORT", "5349");

    iceServers.push({
      urls: [
        `turn:${turnHost}:${port}?transport=udp`,
        `turn:${turnHost}:${port}?transport=tcp`,
        `turns:${turnHost}:${tlsPort}?transport=tcp`,
      ],
      username,
      credential,
    });

    return { iceServers };
  }
}
