---
title: Run in Docker
description: Run Hearthscale Server in a container on a home server or a NAS, and set it up from your browser.
---

The Server image runs the same `hearthd` as the [one-line install](/docs/cli/start/install). It keeps its models and settings in one volume, and serves a setup page on port 7285. It runs on 64-bit x86 (x64) computers.

## Start the container

Save this as `compose.yaml`, then run `docker compose up -d` in the same folder.

```yaml
services:
  hearthscale:
    image: hearthscale/server
    container_name: hearthscale
    hostname: homelab
    restart: unless-stopped
    ports:
      - '7285:7285'
    volumes:
      - hearthscale:/data

volumes:
  hearthscale:
```

`hostname` is the name your computers show for this Server. The first start downloads the runtime builds the computer can run.

Without Compose, this command does the same:

```sh
docker run -d --name hearthscale --hostname homelab --restart unless-stopped -p 7285:7285 -v hearthscale:/data hearthscale/server
```

The image is also published as `ghcr.io/t-r3x3r/hearthscale-server`.

## Use the graphics card {#gpu}

::::tabs
:::tab{title="NVIDIA"}
Install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) on the host, then add this to the service:

```yaml
deploy:
  resources:
    reservations:
      devices:
        - driver: nvidia
          count: all
          capabilities: [gpu]
```

With `docker run`, add `--gpus all`. Language models then run with CUDA.
:::
:::tab{title="AMD and Intel"}
Give the container the graphics devices and the group that may use them. On the host, `getent group render | cut -d: -f3` prints that group's number.

```yaml
devices:
  - /dev/dri
group_add:
  - '989'
```

Use the number `getent` printed. The Server then runs its models with Vulkan.
:::
::::

Without a graphics card, the Server runs every model on the processor.

## Set it up {#setup}

Open `http://<server>:7285` in a browser on any computer on the same network. `<server>` is the address of the computer that runs Docker, such as `192.168.1.20`, or its local name, such as `nas.local`.

:::figure{caption="The setup page of a Server named homelab."}
![The setup page: the Hearthscale mark, Set up homelab, the Link to your account button, and the Server's endpoint id below it.](/docs/images/server-setup-light.jpg)
:::

Choose **Link to your account**, then sign in and approve the Server in the tab that opens. Every computer on your account can then use and manage it.

To use the Server without an account, open **Settings → Providers → Add a computer** in Hearthscale, enter the endpoint id the page shows, and choose **Add by endpoint id**. Your computer then shows on the page. Choose **Allow** beside it. Hearthscale checks again by itself; **Check again** beside the Server does it at once.

Once the Server is set up, the page only shows its state. Until then, anyone on your network who opens the page can set it up, so set it up right after you start it.

## Manage it {#manage}

In Hearthscale, click the system button near the bottom of the rail, then the Server's name. Its window opens. See [Manage from another computer](/docs/server/sharing/manage).

To use `hearthd` itself, run it inside the container:

```sh
docker exec -it hearthscale hearthd             # the dashboard
docker exec hearthscale hearthd status
```

## Update it {#update}

When a newer version is out, the Server's window shows **Update** at the bottom left. Pull the newer image and start the container again.

::::tabs
:::tab{title="Compose"}
In the folder with `compose.yaml`:

```sh
docker compose pull
docker compose up -d
```

:::
:::tab{title="docker run"}
Remove the container, then run the same command as before:

```sh
docker pull hearthscale/server
docker stop hearthscale
docker rm hearthscale
docker run -d --name hearthscale --hostname homelab --restart unless-stopped -p 7285:7285 -v hearthscale:/data hearthscale/server
```

:::
::::

Your models and settings stay in the volume.

## Good to know

- **Memory:** a memory limit on the container, such as `mem_limit: 16g`, is the most the Server plans to use.
- **Network:** your computers reach the Server over encrypted connections that need no open port. Port 7285 is only for the setup page.
- **Finding it on your network:** Hearthscale lists the Server under **Add a computer** only when the container uses the host's network, with `network_mode: host`. Otherwise, use your account or the endpoint id.
- **Data:** everything the Server keeps is in the volume, its endpoint id included. Back it up to keep them.
