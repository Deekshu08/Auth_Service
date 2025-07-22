import { NestFactory } from "@nestjs/core";
import { MicroserviceOptions, Transport } from "@nestjs/microservices";
import { join } from "path";
import mongoose from "mongoose";
import * as dotenv from "dotenv";
import { AuthModule } from "./auth.module";

dotenv.config();

async function bootstrap() {
  try {
    await mongoose.connect(
      process.env.MONGODB_URI ||
        "mongodb+srv://akshatsrivastava1:5mFEh9m2Xq3OMZh2@cluster0.cskfle2.mongodb.net/social_media?retryWrites=true&w=majority&appName=Cluster0"
    );
    console.log(`Connected to MongoDB: ${process.env.MONGODB_URI}`);

    const grpcApp = await NestFactory.createMicroservice<MicroserviceOptions>(
      AuthModule,
      {
        transport: Transport.GRPC,
        options: {
          package: "auth",
          protoPath: join(process.cwd(), "src/proto/auth.proto"),
          url: "localhost:50054",
          loader: {
            keepCase: true,
          },
        },
      }
    );

    await grpcApp.listen();

    const httpApp = await NestFactory.create(AuthModule);
    await httpApp.listen(3003);
    console.log("Auth HTTP server is running on http://localhost:3003");
  } catch (err) {
    console.error("Failed to start Auth Service:", err);
    process.exit(1);
  }
}

bootstrap();
