// Generated from frozen c63ca7736e3fef0f9b57ab8ec9ba9d021acc17ed. Run tools/as3-native-port/export-mail-rules.mjs; do not edit.
import z from 'zod';
import { Filter } from 'bad-words';
import { randomUUID as v4 } from 'node:crypto';
export function createOriginalMailRules(postgres, getCurrentDateTime, getFriendIds, mailboxErr, permissionErr) {
    class Message {
        id = v4();
        reportid = "0";
        truceid = null;
        trucestate = null;
        migratestate = null;
        coords = null;
        worldid = null;
        baseid = null;
        createdAt = new Date();
        selectUnread(userid) {
            this.unread = this.userid === userid ? this.userUnread : this.targetUnread;
        }
    }
    class Thread {
        id = v4();
        createdAt = new Date();
    }
    class Truce {
        status = TruceStatus.REQUESTED;
        created_at = new Date();
    }
    class User {
    }
    class Save {
    }
    class WorldMapCell {
    }
    const models = { Message, Thread, Truce, User, Save, WorldMapCell };
    const Status = { OK: 200 };
    const MapRoomVersion = { V1: 1 };
    const MigrateStatus = { REQUESTED: 'requested' };
    const logger = { error() { } };
    const FilterFrontendKeys = instance => Object.fromEntries(Object.entries(instance).filter(([key]) => ["messageid", "threadid", "updatetime", "userid", "targetid", "messagetype", "unread", "message", "subject", "messagecount", "reportid", "truceid", "trucestate", "migratestate", "coords", "worldid", "baseid"].includes(key)));
    let MessageType;
    (function (MessageType) {
        MessageType["MESSAGE"] = "message";
        MessageType["TRUCE_REQUEST"] = "trucerequest";
        MessageType["TRUCE_ACCEPT"] = "truceaccept";
        MessageType["TRUCE_REJECT"] = "trucereject";
        MessageType["MIGRATE_REQUEST"] = "migraterequest";
        MessageType["MIGRATE_REVOKE"] = "migraterevoke";
    })(MessageType || (MessageType = {}));
    let TruceStatus;
    (function (TruceStatus) {
        TruceStatus["REQUESTED"] = "requested";
        TruceStatus["ACCEPTED"] = "accepted";
        TruceStatus["REJECTED"] = "rejected";
    })(TruceStatus || (TruceStatus = {}));
    const devConfig = { allowedMessageType: Object.fromEntries(Object.values(MessageType).map(type => [type, true])) };
    const handleMigrateInvite = () => { throw mailboxErr(); }, handleMigrateRevoke = () => { throw mailboxErr(); };
    const SendMessageSchema = z.object({
        /**
         * The subject of the message, set when compose first thread
         * @type {string}
         */
        subject: z.string(),
        /**
         * The message type.
         * @type {MessageType}
         */
        type: z.enum(MessageType),
        /**
         * the content of the message
         */
        message: z.string().max(580).min(1),
        /**
         * userid of the recipient of the message
         * @type {number}
         */
        targetid: z.string().transform((id) => parseInt(id)),
        /**
         * the id of the thread
         * @type {number}
         */
        threadid: z.string().transform((id) => parseInt(id)),
        /**
         * The baseid of the reciepent for migraterequest.
         * @type {string}
         */
        targetbaseid: z.string(),
        /**
         * The baseid for migraterequest.
         * @type {string}
         */
        baseid: z.string().optional(),
    });
    const GetMessageSchema = z.object({
        /**
         * the id of the thread
         * @type {number}
         */
        threadid: z.string().transform((id) => parseInt(id)),
    });
    const ReportMessageSchema = z.object({
        /**
         * the id of the thread
         * @type {number}
         */
        threadid: z.string().transform((id) => parseInt(id)),
        /**
         * reason of the block
         */
        reason: z.string(),
    });
    const findOrCreateThread = async (threadId, targetId, userId) => {
        // First, we attempt to find an existing thread
        if (threadId > 0) {
            const thread = await postgres.em.findOne(Thread, {
                threadid: threadId,
                $or: [{ userid: userId }, { targetid: userId }],
            });
            if (!thread)
                throw mailboxErr();
            return thread;
        }
        // Otherwise, create a new thread
        const [lastThread] = await postgres.em.find(Thread, {}, { orderBy: { threadid: "DESC" }, limit: 1 });
        const newThread = new Thread();
        newThread.userid = userId;
        newThread.targetid = targetId;
        newThread.threadid = lastThread ? lastThread.threadid + 1 : 1;
        newThread.messagecount = 0;
        postgres.em.persist(newThread);
        await postgres.em.flush();
        return newThread;
    };
    const findUserMessages = async (user, filter) => {
        const messages = await postgres.em.find(Message, {
            $or: [{ userid: user.userid }, { targetid: user.userid }],
            ...filter,
        }, {
            orderBy: { createdAt: "ASC" },
        });
        return messages.map((message, index) => {
            message.selectUnread(user.userid);
            message.messageid = index.toString();
            return message;
        });
    };
    const countUnreadMessage = (userid) => {
        return postgres.em.count(Message, {
            $or: [
                {
                    userid: userid,
                    userUnread: 1,
                },
                {
                    targetid: userid,
                    targetUnread: 1,
                },
            ],
        });
    };
    const TRUCE_DURATION = 14 * 24 * 60 * 60;
    const TruceSchema = z.object({
        baseid: z.string(),
        message: z.string().max(580).min(1),
    });
    const requestTruce = async (ctx) => {
        const user = ctx.authUser;
        const { baseid, message } = TruceSchema.parse(ctx.request.body);
        const targetSave = await postgres.em.findOne(Save, { baseid });
        if (!targetSave)
            throw mailboxErr();
        if (targetSave.saveuserid === user.userid)
            throw permissionErr();
        const targetUserid = targetSave.saveuserid;
        const existingTruce = await postgres.em.findOne(Truce, {
            $and: [
                {
                    $or: [
                        { initiator_userid: user.userid, recipient_userid: targetUserid },
                        { initiator_userid: targetUserid, recipient_userid: user.userid },
                    ],
                },
                {
                    $or: [
                        { status: TruceStatus.REQUESTED },
                        { status: TruceStatus.ACCEPTED, expires_at: { $gt: getCurrentDateTime() } },
                    ],
                },
            ],
        });
        if (existingTruce)
            throw permissionErr();
        const truce = postgres.em.create(Truce, {
            initiator_userid: user.userid,
            recipient_userid: targetUserid,
            status: TruceStatus.REQUESTED,
            created_at: new Date(),
        });
        postgres.em.persist(truce);
        await postgres.em.flush();
        const thread = await findOrCreateThread(0, targetUserid, user.userid);
        thread.truce_id = truce.id;
        thread.trucestate = TruceStatus.REQUESTED;
        const newMessage = postgres.em.create(Message, {
            threadid: thread.threadid,
            userid: user.userid,
            targetid: targetUserid,
            messagetype: "trucerequest",
            userUnread: 0,
            targetUnread: 1,
            subject: `Truce Request from ${user.username}`,
            message,
            updatetime: getCurrentDateTime(),
        });
        thread.messagecount++;
        thread.lastMessage = newMessage;
        postgres.em.persist(thread);
        await postgres.em.flush();
        const recipient = await postgres.em.findOne(User, { userid: targetUserid }, { populate: ["save"], fields: ["save.unreadmessages"] });
        if (recipient?.save) {
            recipient.save.unreadmessages = await countUnreadMessage(targetUserid);
            postgres.em.persist(recipient);
            await postgres.em.flush();
        }
        ctx.status = Status.OK;
        ctx.body = { error: 0 };
    };
    const handleTruceRequest = async (userid, recipientId, thread) => {
        const existingTruce = await postgres.em.findOne(Truce, {
            $and: [
                {
                    $or: [
                        { initiator_userid: userid, recipient_userid: recipientId },
                        { initiator_userid: recipientId, recipient_userid: userid },
                    ],
                },
                {
                    $or: [
                        { status: TruceStatus.REQUESTED },
                        { status: TruceStatus.ACCEPTED, expires_at: { $gt: getCurrentDateTime() } },
                    ],
                },
            ],
        });
        if (existingTruce)
            throw permissionErr();
        const truce = postgres.em.create(Truce, {
            initiator_userid: userid,
            recipient_userid: recipientId,
            status: TruceStatus.REQUESTED,
            created_at: new Date(),
        });
        postgres.em.persist(truce);
        await postgres.em.flush();
        thread.truce_id = truce.id;
        thread.trucestate = TruceStatus.REQUESTED;
    };
    const handleTruceResponse = async (userid, thread, status) => {
        if (!thread.truce_id)
            throw mailboxErr();
        const truce = await postgres.em.findOne(Truce, { id: thread.truce_id });
        if (!truce || truce.status !== TruceStatus.REQUESTED)
            throw mailboxErr();
        if (truce.recipient_userid !== userid)
            throw permissionErr();
        truce.status = status;
        thread.trucestate = status;
        if (status === TruceStatus.ACCEPTED) {
            truce.expires_at = getCurrentDateTime() + TRUCE_DURATION;
        }
        postgres.em.persist(truce);
    };
    const isTruceActive = async (userId, targetId) => {
        const truce = await postgres.em.findOne(Truce, {
            $and: [
                {
                    $or: [
                        { initiator_userid: userId, recipient_userid: targetId },
                        { initiator_userid: targetId, recipient_userid: userId },
                    ],
                },
                {
                    status: TruceStatus.ACCEPTED,
                    expires_at: { $gt: getCurrentDateTime() },
                },
            ],
        });
        return truce !== null;
    };
    const getTruces = async (currentUserId, ownerIds) => {
        if (currentUserId === undefined || !ownerIds.length)
            return new Map();
        const activeTruces = new Map();
        const now = getCurrentDateTime();
        const truces = await postgres.em.find(Truce, {
            $and: [
                {
                    $or: [
                        { initiator_userid: currentUserId, recipient_userid: { $in: ownerIds } },
                        { recipient_userid: currentUserId, initiator_userid: { $in: ownerIds } },
                    ],
                },
                {
                    $or: [
                        { status: TruceStatus.REQUESTED },
                        { status: TruceStatus.ACCEPTED, expires_at: { $gt: now } },
                    ],
                },
            ],
        });
        for (const truce of truces) {
            const isInitiator = truce.initiator_userid === currentUserId;
            const targetUserId = isInitiator ? truce.recipient_userid : truce.initiator_userid;
            activeTruces.set(targetUserId, { trucestate: truce.status, expires_at: truce.expires_at });
        }
        return activeTruces;
    };
    const RECIPIENT_FIELDS = [
        "blockedUsers",
        "save.unreadmessages",
        "save.mapversion",
    ];
    const sendMessage = async (ctx) => {
        try {
            const { userid, blockedUsers } = ctx.authUser;
            const message = SendMessageSchema.parse(ctx.request.body);
            const isAllowedToSend = devConfig.allowedMessageType[message.type];
            if (!isAllowedToSend) {
                ctx.status = Status.OK;
                ctx.body = { error: 1, message: "Message type disabled on server" };
                return;
            }
            // Profanity filter
            const filter = new Filter();
            const filteredSubject = filter.clean(message.subject);
            const filteredMessage = filter.clean(message.message);
            const { threadid, targetid } = message;
            const thread = await findOrCreateThread(threadid, targetid, userid);
            const isSender = thread.userid === userid;
            const messageTargetId = isSender ? thread.targetid : thread.userid;
            const recipient = await postgres.em.findOne(User, { userid: messageTargetId }, { populate: ["save"], fields: RECIPIENT_FIELDS });
            if (!recipient || !recipient.save) {
                ctx.status = Status.OK;
                ctx.body = { error: 1 };
                return;
            }
            // Check if either user has blocked the other
            if (blockedUsers.includes(messageTargetId) || recipient.blockedUsers.includes(userid)) {
                ctx.status = Status.OK;
                ctx.body = { error: 1, message: "Cannot send message to this user" };
                return;
            }
            const invited = {
                userid: messageTargetId,
                mapversion: recipient.save.mapversion,
            };
            switch (message.type) {
                case MessageType.TRUCE_REQUEST:
                    await handleTruceRequest(userid, messageTargetId, thread);
                    break;
                case MessageType.TRUCE_ACCEPT:
                    await handleTruceResponse(userid, thread, TruceStatus.ACCEPTED);
                    break;
                case MessageType.TRUCE_REJECT:
                    await handleTruceResponse(userid, thread, TruceStatus.REJECTED);
                    break;
                case MessageType.MIGRATE_REQUEST:
                    await handleMigrateInvite(userid, invited, message.baseid, thread);
                    break;
                case MessageType.MIGRATE_REVOKE:
                    await handleMigrateRevoke(userid, thread);
                    break;
            }
            const newMessage = postgres.em.create(Message, {
                threadid: thread.threadid,
                userid,
                targetid: messageTargetId,
                messagetype: message.type,
                userUnread: 0,
                targetUnread: 1,
                subject: filteredSubject,
                message: filteredMessage,
                updatetime: getCurrentDateTime(),
            });
            thread.messagecount++;
            thread.lastMessage = newMessage;
            postgres.em.persist(thread);
            await postgres.em.flush();
            const count = await countUnreadMessage(messageTargetId);
            recipient.save.unreadmessages = count;
            postgres.em.persist(recipient);
            await postgres.em.flush();
            ctx.status = Status.OK;
            ctx.body = {
                error: 0,
                messageid: 0,
                threadid: thread.threadid,
            };
        }
        catch (err) {
            logger.error(`Error sending message: ${err}`);
            throw mailboxErr();
        }
    };
    const getMessageTargets = async (ctx) => {
        try {
            const user = ctx.authUser;
            const [threads, friendIds] = await Promise.all([
                postgres.em.find(Thread, {
                    $or: [{ userid: user.userid }, { targetid: user.userid }],
                }, { orderBy: { threadid: "DESC" } }),
                getFriendIds(user.userid),
            ]);
            const partnerIds = threads.map((thread) => thread.userid === user.userid ? thread.targetid : thread.userid);
            const blocked = new Set(user.blockedUsers);
            const targetIds = [...new Set([...partnerIds, ...friendIds])].filter((targetId) => !blocked.has(targetId));
            if (!targetIds.length) {
                ctx.status = Status.OK;
                ctx.body = { targets: {} };
                return;
            }
            const users = await postgres.em.find(User, {
                userid: { $in: targetIds },
            }, {
                fields: ["userid", "username", "last_name", "pic_square", "save.mapversion"],
            });
            const targets = Object.fromEntries(users.map((target) => [
                target.userid,
                {
                    friend: friendIds.has(target.userid) ? 1 : 0,
                    mapver: target.save?.mapversion ?? MapRoomVersion.V1,
                    first_name: target.username,
                    last_name: target.last_name,
                    pic_square: target.pic_square,
                },
            ]));
            ctx.status = Status.OK;
            ctx.body = { targets };
        }
        catch (err) {
            throw mailboxErr();
        }
    };
    const INVITED_CELL_FIELDS = ["baseid", "x", "y", "world"];
    const getMessageThreads = async (ctx) => {
        const user = ctx.authUser;
        try {
            const threads = await postgres.em.find(Thread, {
                $or: [{ userid: user.userid }, { targetid: user.userid }],
            }, { populate: ["lastMessage"] });
            const blockedUsers = new Set(user.blockedUsers);
            // Filter out threads with blocked users and ensure they have lastMessage
            const filteredThreads = threads.filter((thread) => {
                const targetUser = thread.userid === user.userid ? thread.targetid : thread.userid;
                return thread.lastMessage && !blockedUsers.has(targetUser);
            });
            // Only an open invitation needs its outpost
            const invitedBaseids = filteredThreads.flatMap((thread) => {
                const baseid = thread.migrate_baseid;
                const inviteIsOpen = thread.migratestate === MigrateStatus.REQUESTED;
                return inviteIsOpen && baseid ? [baseid] : [];
            });
            const invitedCells = invitedBaseids.length
                ? await postgres.em.find(WorldMapCell, { baseid: { $in: invitedBaseids } }, { fields: INVITED_CELL_FIELDS })
                : [];
            const outposts = new Map(invitedCells.map((cell) => [cell.baseid, cell]));
            const threadMessages = filteredThreads.flatMap((thread, index) => {
                if (!thread.lastMessage)
                    return [];
                const lastMessage = thread.lastMessage;
                const isSender = lastMessage.userid === user.userid;
                lastMessage.selectUnread(user.userid);
                lastMessage.messageid = index.toString();
                lastMessage.messagecount = thread.messagecount;
                lastMessage.trucestate = thread.trucestate ?? null;
                lastMessage.migratestate = thread.migratestate ?? null;
                const outpost = thread.migrate_baseid ? outposts.get(thread.migrate_baseid) : undefined;
                if (outpost) {
                    lastMessage.baseid = outpost.baseid;
                    lastMessage.coords = [outpost.x, outpost.y];
                    lastMessage.worldid = outpost.world.uuid;
                }
                lastMessage.userid = isSender ? lastMessage.targetid : lastMessage.userid;
                lastMessage.reportid = "0";
                return [lastMessage];
            });
            const threadsList = Object.fromEntries(threadMessages.map((message) => [
                message.threadid,
                FilterFrontendKeys(message),
            ]));
            ctx.status = Status.OK;
            ctx.body = { error: 0, threads: threadsList };
        }
        catch (err) {
            logger.error(`Error getting message threads: ${err}`);
            throw mailboxErr();
        }
    };
    const getMessageThread = async (ctx) => {
        try {
            const user = ctx.authUser;
            const userSave = user.save;
            await postgres.em.populate(user, ["save"], { fields: ["save.unreadmessages"] });
            const { threadid } = GetMessageSchema.parse(ctx.request.body);
            const messages = await findUserMessages(user, { threadid });
            const hasUnreadMessage = messages.some((message) => message.unread === 1);
            if (hasUnreadMessage) {
                messages.forEach((message) => {
                    if (message.userid === user.userid) {
                        message.userUnread = 0;
                        message.unread = 0;
                    }
                    else {
                        message.targetUnread = 0;
                        message.unread = 0;
                    }
                });
                postgres.em.persist(messages);
                await postgres.em.flush();
                const count = await countUnreadMessage(user.userid);
                userSave.unreadmessages = count;
                await postgres.em.flush();
            }
            const thread = Object.fromEntries(messages.map((message) => [
                message.messageid,
                FilterFrontendKeys(message),
            ]));
            ctx.status = Status.OK;
            ctx.body = { error: 0, thread };
        }
        catch (err) {
            throw mailboxErr();
        }
    };
    const reportMessageThread = async (ctx) => {
        const user = ctx.authUser;
        const { threadid } = ReportMessageSchema.parse(ctx.request.body);
        const thread = await postgres.em.findOne(Thread, { threadid });
        if (!thread)
            throw mailboxErr();
        // Determine the other user in the thread
        const blockedUserId = thread.userid === user.userid ? thread.targetid : thread.userid;
        if (user.blockedUsers.includes(blockedUserId)) {
            ctx.status = Status.OK;
            ctx.body = { error: 0 };
            return;
        }
        user.blockedUsers.push(blockedUserId);
        postgres.em.persist(user);
        await postgres.em.flush();
        ctx.status = Status.OK;
        ctx.body = { error: 0 };
    };
    return { models, requestTruce, sendMessage, getMessageTargets, getMessageThreads, getMessageThread, reportMessageThread, isTruceActive, getTruces };
}
