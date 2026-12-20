import React, { useEffect, useRef, useState } from 'react';
import * as d3 from 'd3';
import { CanvasGraph, D3Node, D3Edge } from '@/types/canvas.types';

interface CanvasProps {
  graph: CanvasGraph;
  onNodeClick?: (node: D3Node) => void;
  onNodeDrag?: (node: D3Node) => void;
  width?: number;
  height?: number;
}

const Canvas: React.FC<CanvasProps> = ({
  graph,
  onNodeClick,
  onNodeDrag,
  width: maxWidth = 1200,
  height = 900 // Increased from 800 for better spacing
}) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [, setSelectedNode] = useState<D3Node | null>(null);
  const [transform, setTransform] = useState({ k: 1, x: 0, y: 0 });
  // Lay the columns out across the width actually available. A fixed 1200px layout had to
  // be zoomed out until the labels were unreadable whenever the sidebars were showing.
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.min(maxWidth, Math.floor(entry.contentRect.width)));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [maxWidth]);

  // Group nodes by type and filter to top items only
  const groupNodesByType = (nodes: D3Node[]) => {
    const groups: { [key: string]: D3Node[] } = {
      entry: [],
      emotion: [],
      theme: [],
      pattern: [],
      distortion: []
    };
    
    nodes.forEach(node => {
      if (groups[node.type]) {
        groups[node.type].push(node);
      }
    });
    
    // Sort and filter each group to top 5 items
    // Scoring based on: frequency (40%), connections (40%), recency (20%)
    Object.keys(groups).forEach(type => {
      groups[type] = groups[type]
        .map(node => {
          const frequency = (node.metadata?.frequency as number) || 1;
          const connectionCount = graph.edges.filter(
            e => e.sourceId === node.id || e.targetId === node.id
          ).length;
          const createdAt = node.metadata?.createdAt ? new Date(node.metadata.createdAt as string).getTime() : 0;
          const recencyScore = createdAt ? (createdAt / Date.now()) : 0;
          
          // Calculate importance score
          const score = (frequency * 0.4) + (connectionCount * 0.4) + (recencyScore * 0.2);
          
          return { ...node, importanceScore: score };
        })
        .sort((a, b) => (b.importanceScore || 0) - (a.importanceScore || 0))
        .slice(0, 5); // Keep only top 5
    });
    
    return groups;
  };

  useEffect(() => {
    if (!svgRef.current || !graph || width === 0) return;
    if (!graph.nodes || !graph.edges) {
      console.error('Invalid graph data:', graph);
      return;
    }
    if (graph.nodes.length === 0) {
      console.warn('Graph has no nodes');
      return;
    }

    try {
      // Clear previous content
      d3.select(svgRef.current).selectAll('*').remove();

    // Create SVG
    const svg = d3.select(svgRef.current);
    
    // Create container for zoom/pan
    const g = svg.append('g');

    // Setup zoom behavior
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        g.attr('transform', event.transform);
        setTransform({
          k: event.transform.k,
          x: event.transform.x,
          y: event.transform.y,
        });
      });

    // The zoom buttons need this same behavior; a new d3.zoom() has no listener to move the graph
    zoomRef.current = zoom;
    svg.call(zoom);

    // Start at 100%, since the layout already fits the available width
    svg.call(zoom.transform as any, d3.zoomIdentity);

    // Group nodes by type for organized layout
    const groupedNodes = groupNodesByType(graph.nodes);
    
    // Position nodes in organized columns by type
    const columnWidth = width / 5;
    const columns = [
      { type: 'entry', x: columnWidth * 0.5, label: '📝 Entries' },
      { type: 'emotion', x: columnWidth * 1.5, label: '💭 Emotions' },
      { type: 'theme', x: columnWidth * 2.5, label: '💡 Themes' },
      { type: 'pattern', x: columnWidth * 3.5, label: '🔄 Patterns' },
      { type: 'distortion', x: columnWidth * 4.5, label: '⚠️ Distortions' }
    ];

    const nodes: D3Node[] = [];
    columns.forEach((col) => {
      const typeNodes = groupedNodes[col.type] || [];
      if (typeNodes.length === 0) return;
      // Increased minimum spacing to prevent label overlap
      const spacing = Math.max(120, Math.min(150, (height - 200) / typeNodes.length));
      
      typeNodes.forEach((node, i) => {
        nodes.push({
          ...node,
          x: col.x,
          y: 150 + i * spacing,
          fx: col.x, // Fix X position to keep columns
          fy: undefined
        });
      });
    });

    // Create set of node IDs for efficient lookup
    const nodeIds = new Set(nodes.map(n => n.id));
    
    // Create a map of node type to check adjacency
    const nodeTypeMap = new Map(nodes.map(n => [n.id, n.type]));
    
    // Define adjacent column pairs (only allow connections between adjacent columns)
    const adjacentTypes: [string, string][] = [
      ['entry', 'emotion'],
      ['emotion', 'theme'],
      ['theme', 'pattern'],
      ['pattern', 'distortion']
    ];
    
    // Group edges by column pair to ensure balanced distribution
    const edgesByPair = new Map<string, typeof graph.edges>();
    
    graph.edges.forEach(e => {
      if (!nodeIds.has(e.sourceId) || !nodeIds.has(e.targetId)) return;
      
      const sourceType = nodeTypeMap.get(e.sourceId);
      const targetType = nodeTypeMap.get(e.targetId);
      
      // Check which adjacent pair this edge belongs to
      adjacentTypes.forEach(([type1, type2]) => {
        if ((sourceType === type1 && targetType === type2) || 
            (sourceType === type2 && targetType === type1)) {
          const pairKey = `${type1}-${type2}`;
          if (!edgesByPair.has(pairKey)) {
            edgesByPair.set(pairKey, []);
          }
          edgesByPair.get(pairKey)!.push(e);
        }
      });
    });
    
    // Process each column pair independently to ensure all get connections
    const selectedEdges: typeof graph.edges = [];
    const nodeConnectionCounts = new Map<string, number>();
    
    adjacentTypes.forEach(([type1, type2]) => {
      const pairKey = `${type1}-${type2}`;
      const pairEdges = edgesByPair.get(pairKey) || [];
      
      // Sort by weight and take top connections for this pair
      pairEdges
        .sort((a, b) => b.weight - a.weight)
        .forEach(e => {
          const sourceCount = nodeConnectionCounts.get(e.sourceId) || 0;
          const targetCount = nodeConnectionCounts.get(e.targetId) || 0;
          
          // Allow up to 5 connections per node
          if (sourceCount < 5 && targetCount < 5) {
            selectedEdges.push(e);
            nodeConnectionCounts.set(e.sourceId, sourceCount + 1);
            nodeConnectionCounts.set(e.targetId, targetCount + 1);
          }
        });
    });
    
    const edges: D3Edge[] = selectedEdges.map(e => ({
      ...e,
      source: e.sourceId,
      target: e.targetId,
    }));

    // Simplified simulation - only allow vertical movement within columns
    const simulation = d3.forceSimulation<D3Node>(nodes)
      .force('link', d3.forceLink<D3Node, D3Edge>(edges)
        .id(d => d.id)
        .distance(100)
        .strength(0.3)
      )
      .force('collision', d3.forceCollide<D3Node>()
        .radius(60) // Increased to account for label height
        .strength(1.0)
      )
      .force('y', d3.forceY<D3Node>(d => d.y || height / 2).strength(0.1));

    // Draw column backgrounds
    g.append('g')
      .selectAll('rect')
      .data(columns)
      .enter().append('rect')
      .attr('x', d => d.x - columnWidth / 2 + 10)
      .attr('y', 50)
      .attr('width', columnWidth - 20)
      .attr('height', height - 60)
      .attr('fill', '#f9fafb')
      .attr('stroke', '#e5e7eb')
      .attr('stroke-width', 1)
      .attr('rx', 8);

    // Draw column headers
    g.append('g')
      .selectAll('text')
      .data(columns)
      .enter().append('text')
      .attr('x', d => d.x)
      .attr('y', 30)
      .attr('text-anchor', 'middle')
      .attr('font-size', '14px')
      .attr('font-weight', '600')
      .attr('fill', '#374151')
      .text(d => d.label);

    // Draw edges (behind nodes)
    const link = g.append('g')
      .selectAll('line')
      .data(edges)
      .enter().append('line')
      .attr('stroke', '#9ca3af')
      .attr('stroke-width', 2.5)
      .attr('stroke-opacity', 0.6);

    // Draw nodes
    const node = g.append('g')
      .selectAll('g')
      .data(nodes)
      .enter().append('g')
      .call(d3.drag<SVGGElement, D3Node>()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended)
      );

    // Node circles with consistent sizing
    node.append('circle')
      .attr('r', 24)
      .attr('fill', d => (d.metadata?.color as string) || '#6366f1')
      .attr('stroke', '#fff')
      .attr('stroke-width', 2.5)
      .style('cursor', 'pointer')
      .style('filter', 'drop-shadow(0 2px 4px rgba(0,0,0,0.1))')
      .on('click', (event, d) => {
        event.stopPropagation();
        setSelectedNode(d);
        onNodeClick?.(d);
      })
      .on('mouseenter', function() {
        d3.select(this)
          .transition()
          .duration(200)
          .attr('r', 28)
          .attr('stroke-width', 3);
      })
      .on('mouseleave', function() {
        d3.select(this)
          .transition()
          .duration(200)
          .attr('r', 24)
          .attr('stroke-width', 2.5);
      });

    // Node icons
    node.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '.35em')
      .attr('font-size', '16px')
      .attr('pointer-events', 'none')
      .text(d => {
        switch (d.type) {
          case 'entry': return '📝';
          case 'emotion': return '💭';
          case 'theme': return '💡';
          case 'pattern': return '🔄';
          case 'distortion': return '⚠️';
          default: return '●';
        }
      });

    // Node labels, wrapped to fit the column and capped at two lines.
    // The full label shows on hover.
    const maxCharsPerLine = Math.max(8, Math.floor(Math.min(100, columnWidth - 20) / 7)); // ~7px per character
    node.each(function(d) {
      const nodeGroup = d3.select(this);
      nodeGroup.append('title').text(d.label);

      const lines: string[] = [];
      let line = '';
      d.label.split(/\s+/).forEach((word) => {
        const testLine = line ? `${line} ${word}` : word;
        if (testLine.length > maxCharsPerLine && line) {
          lines.push(line);
          line = word;
        } else {
          line = testLine;
        }
      });
      if (line) lines.push(line);

      const shownLines = lines.slice(0, 2);
      if (lines.length > 2) {
        shownLines[1] = `${shownLines[1].slice(0, maxCharsPerLine - 1)}…`;
      }

      shownLines.forEach((text, lineNumber) => {
        nodeGroup.append('text')
          .attr('text-anchor', 'middle')
          .attr('y', 38 + lineNumber * 13)
          .attr('font-size', '11px')
          .attr('font-weight', '500')
          .attr('fill', '#374151')
          .attr('pointer-events', 'none')
          .text(text);
      });
    });

    // Frequency badges removed for simplicity

    // Update positions on each tick
    simulation.on('tick', () => {
      link
        .attr('x1', d => (d.source as D3Node).x!)
        .attr('y1', d => (d.source as D3Node).y!)
        .attr('x2', d => (d.target as D3Node).x!)
        .attr('y2', d => (d.target as D3Node).y!);

      node
        .attr('transform', d => `translate(${d.x},${d.y})`);
    });

    function dragstarted(event: d3.D3DragEvent<SVGGElement, D3Node, D3Node>) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      event.subject.fx = event.subject.x;
      event.subject.fy = event.subject.y;
    }

    function dragged(event: d3.D3DragEvent<SVGGElement, D3Node, D3Node>) {
      event.subject.fx = event.x;
      event.subject.fy = event.y;
    }

    function dragended(event: d3.D3DragEvent<SVGGElement, D3Node, D3Node>) {
      if (!event.active) simulation.alphaTarget(0);
      event.subject.fx = null;
      event.subject.fy = null;
      onNodeDrag?.(event.subject);
    }

      // Cleanup
      return () => {
        simulation.stop();
      };
    } catch (error) {
      console.error('Error rendering canvas:', error);
    }
  }, [graph, width, height, onNodeClick, onNodeDrag]);

  return (
    <div ref={containerRef} className="relative">
      {/* Info banner and zoom level, kept above the drawing so they don't cover the column headers */}
      <div className="flex items-start justify-between gap-4 mb-3">
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 shadow-sm max-w-md">
          <p className="text-xs text-blue-800">
            <span className="font-semibold">📊 Showing top 5 items per category</span>
            <br />
            Ranked by frequency (40%), connections (40%), and recency (20%)
          </p>
        </div>
        <div className="px-3 py-1 bg-white border border-gray-300 rounded-lg shadow text-sm">
          {Math.round(transform.k * 100)}%
        </div>
      </div>

      <svg
        ref={svgRef}
        width={width}
        height={height}
        className="border border-gray-200 rounded-lg bg-white"
      />

      {/* Zoom controls */}
      <div className="absolute bottom-4 right-4 flex flex-col gap-2">
        <button
          onClick={() => {
            if (!svgRef.current || !zoomRef.current) return;
            d3.select(svgRef.current).transition().duration(300).call(
              zoomRef.current.scaleBy as any,
              1.3
            );
          }}
          className="p-2 bg-white border border-gray-300 rounded-lg shadow hover:bg-gray-50 transition-colors"
          title="Zoom In"
        >
          <span className="text-xl font-bold">+</span>
        </button>
        <button
          onClick={() => {
            if (!svgRef.current || !zoomRef.current) return;
            d3.select(svgRef.current).transition().duration(300).call(
              zoomRef.current.scaleBy as any,
              0.7
            );
          }}
          className="p-2 bg-white border border-gray-300 rounded-lg shadow hover:bg-gray-50 transition-colors"
          title="Zoom Out"
        >
          <span className="text-xl font-bold">−</span>
        </button>
        <button
          onClick={() => {
            if (!svgRef.current || !zoomRef.current) return;
            d3.select(svgRef.current).transition().duration(500).call(
              zoomRef.current.transform as any,
              d3.zoomIdentity
            );
          }}
          className="p-2 bg-white border border-gray-300 rounded-lg shadow hover:bg-gray-50 transition-colors"
          title="Reset View"
        >
          <span className="text-xl">⟲</span>
        </button>
      </div>

    </div>
  );
};

export default Canvas;
